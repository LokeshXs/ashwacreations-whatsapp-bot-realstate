import { setTimeout as sleep } from 'node:timers/promises'
import { and, desc, eq, inArray, isNotNull, isNull, or, sql } from 'drizzle-orm'
import { fromDrizzle, type PgBoss } from 'pg-boss'
import { findAgencyId, type Agency } from './agencies.ts'
import { recentAlerts, resendAlerts } from './alerts.ts'
import type { Ai } from './ai.ts'
import { isConnectionLost, NotSentError, type Channel, type IncomingMessage, type Recipient } from './channel.ts'
import type { ReplyTimes } from './config.ts'
import { transaction, type Database, type Transaction } from './db.ts'
import { instructionsFor } from './instructions.ts'
import { describeClient, type Client } from './leads.ts'
import { findAreas } from './listings.ts'
import { logError } from './log.ts'
import { agencies, agencyChannels, clients, messages } from './schema.ts'
import { toolsFor, type Extras } from './tools.ts'

// There is no text to tell the Client's language from, so it is in English and Hinglish.
export const ASK_TO_TYPE =
  'I can only read text for now. Please type your question. / Main abhi sirf text padh sakta hoon, kripya apna sawaal type karein.'

const photosFailed = (officePhone: string | null) =>
  officePhone
    ? `Sorry, the photos could not be sent. Please contact our office for them: ${officePhone}. / Maaf kijiye, photos nahi bhej paaye. Kripya hamare office se sampark karein.`
    : 'Sorry, the photos could not be sent. / Maaf kijiye, photos nahi bhej paaye.'

/** Dropped connections are retried only this long, so that the job finishes before it expires. */
const RETRY_PHOTOS_FOR_MS = 8000

/** After a silence this long, a Client may want something else than before. */
const RETURNING_AFTER_MS = 24 * 3600_000

/** Keeps the size and cost of an AI call steady in a long chat. */
const HISTORY_LIMIT = 50

// shortcut: a slow AI or channel can fill all of these and make other Clients wait. Raise it when that many chat at once.
const REPLIES_AT_ONCE = 10

type SavedMessage = Pick<typeof messages.$inferSelect, 'direction' | 'text'>

const unansweredBy = (clientId: number) =>
  and(eq(messages.clientId, clientId), eq(messages.direction, 'in'), isNull(messages.answeredAt))

/** Saves Clients' messages and answers them in background jobs. */
export async function startConversations(
  db: Database,
  boss: PgBoss,
  channel: Channel,
  ai: Ai,
  replyTimes: ReplyTimes,
  now: () => Date,
) {
  // One queue per channel, so that switching channel doesn't send one channel's replies through the other.
  const queue = `replies-${channel.name}`
  // A job cut off by losing the database restarts when it expires. That must be longer than an AI call, a send and `release`,
  // and than an AI call, a send, 5 photos and the message that they failed.
  // The delay is capped because a job waiting for its retry takes the place of newer jobs' retries. This tries for about 30 minutes.
  const options = { retryLimit: 60, retryDelay: 1, retryBackoff: true, retryDelayMax: 30, expireInSeconds: 90 }
  // 'stately' allows each Client, by singletonKey, one job per state: queued, waiting for a retry, and running.
  await boss.createQueue(queue, { ...options, policy: 'stately' })
  await boss.updateQueue(queue, options) // createQueue leaves an existing queue as it is

  async function receive(message: IncomingMessage) {
    await transaction(db, async (tx) => {
      const agencyId = await findAgencyId(tx, channel.name, message.address)
      if (agencyId === undefined) {
        console.warn(`Ignored a message to ${channel.name} ${message.address}, which belongs to no Agency`)
        return
      }
      const known = and(
        eq(clients.agencyId, agencyId),
        eq(clients.channel, channel.name),
        eq(clients.channelClientId, message.channelClientId),
      )
      const [before] = await tx.select({ phone: clients.phone }).from(clients).where(known)
      const [client] = await tx
        .insert(clients)
        .values({ agencyId, channel: channel.name, channelClientId: message.channelClientId, phone: message.phone, username: message.username })
        .onConflictDoUpdate({
          target: [clients.agencyId, clients.channel, clients.channelClientId],
          set: { phone: sql`coalesce(excluded.phone, ${clients.phone})`, username: message.username },
        })
        .returning({ id: clients.id })
      if (message.phone && before && !before.phone) await resendAlerts(tx, client!.id, now())
      const [saved] = await tx
        .insert(messages)
        .values({
          clientId: client!.id,
          direction: 'in',
          channelMessageId: message.channelMessageId,
          text: message.text?.replaceAll('\0', '') ?? null, // Postgres can't store NUL
          at: message.at,
        })
        .onConflictDoNothing()
        .returning({ id: messages.id })
      if (saved) await schedule(tx, client!.id, (await secondsUntilDue(tx, client!.id))!)
    })
  }

  /** Seconds until the Client's unanswered messages are due a reply. Undefined if there are none. */
  async function secondsUntilDue(tx: Transaction, clientId: number) {
    const [row] = await tx
      .select({
        seconds: sql<string | null>`extract(epoch from least(
          max(${messages.receivedAt}) + ${replyTimes.afterSeconds} * interval '1 second',
          min(${messages.receivedAt}) + ${replyTimes.atMostAfterSeconds} * interval '1 second'
        ) - now())`,
      })
      .from(messages)
      .where(unansweredBy(clientId))
    return row!.seconds === null ? undefined : Number(row!.seconds)
  }

  /** Does nothing if the Client already has a job queued. That one runs no later, and waits again if it's too early. */
  async function schedule(tx: Transaction, clientId: number, seconds: number) {
    await boss.send(queue, { clientId }, { db: fromDrizzle(tx, sql), singletonKey: String(clientId), startAfter: seconds })
  }

  /** The Client's unanswered messages. If it's too early to reply, returns none and schedules a later job. */
  async function dueMessages(clientId: number) {
    return transaction(db, async (tx) => {
      // Waits for a message that is being saved, as that found this job still queued and made no other.
      await tx.select({ id: clients.id }).from(clients).where(eq(clients.id, clientId)).for('update')
      const seconds = await secondsUntilDue(tx, clientId)
      if (seconds === undefined) return []
      if (seconds > 0) {
        await schedule(tx, clientId, seconds)
        return []
      }
      return tx
        .select({ id: messages.id, direction: messages.direction, text: messages.text })
        .from(messages)
        .where(unansweredBy(clientId))
        .orderBy(messages.id)
    })
  }

  async function reply(clientId: number) {
    const unanswered = await dueMessages(clientId)
    if (unanswered.length === 0) return
    const [chat] = await db
      .select({
        to: { channelClientId: clients.channelClientId, phone: clients.phone },
        address: agencyChannels.address,
        agentId: agencyChannels.agentId,
        agency: agencies,
        client: clients,
      })
      .from(clients)
      .innerJoin(agencies, eq(agencies.id, clients.agencyId))
      .innerJoin(agencyChannels, and(eq(agencyChannels.agencyId, clients.agencyId), eq(agencyChannels.channel, clients.channel)))
      .where(eq(clients.id, clientId))
    if (!chat) return
    const { text, photoLinks, asksName } = await composeReply(chat, unanswered)
    const button = await phoneButton(chat)
    const messageIds = unanswered.map((m) => m.id)

    // Recorded before sending, so that a retry can't send it twice.
    const replyId = await transaction(db, async (tx) => {
      const answered = await tx
        .update(messages)
        .set({ answeredAt: now() })
        .where(and(inArray(messages.id, messageIds), isNull(messages.answeredAt)))
        .returning({ id: messages.id })
      // Only possible if this job outlived its expiry and another took over.
      if (answered.length < messageIds.length) throw new Error('Some of the messages were answered meanwhile')
      if (asksName) await tx.update(clients).set({ nameAskedAt: now() }).where(eq(clients.id, clientId))
      const [saved] = await tx
        .insert(messages)
        .values({ clientId, direction: 'out', text, at: now() })
        .returning({ id: messages.id })
      return saved!.id
    })

    let channelMessageId
    let unsure: unknown
    try {
      channelMessageId = await channel.send(chat.address, chat.to, text, button)
    } catch (error) {
      // After any other error the reply may have arrived. A missing reply is better than a repeated one.
      if (error instanceof NotSentError) {
        await release(messageIds, replyId, asksName ? clientId : undefined)
        throw error
      }
      unsure = error
    }
    // Before anything else can fail, as the reply says that they are coming and the job isn't repeated.
    if (photoLinks.length > 0) await sendPhotos(clientId, chat, photoLinks)
    if (unsure) throw unsure
    await db.update(messages).set({ channelMessageId }).where(eq(messages.id, replyId))
  }

  /** One message per photo, as a link that doesn't work could fail a whole album. */
  async function sendPhotos(
    clientId: number,
    { address, to, agency }: { address: string; to: Recipient; agency: Agency },
    links: string[],
  ) {
    const retryUntil = Date.now() + RETRY_PHOTOS_FOR_MS
    let failed = 0
    for (const link of links) {
      const stopTyping = keepTyping(to)
      try {
        await channel.sendPhoto(address, to, link).catch(async (error) => {
          if (!isConnectionLost(error) || Date.now() > retryUntil) throw error
          // It may have arrived, but unlike a reply, a photo that comes twice is better than none.
          await sleep(1000)
          await channel.sendPhoto(address, to, link)
        })
      } catch (error) {
        // After any other error, such as no answer in time, the photo has probably arrived.
        if (error instanceof NotSentError || isConnectionLost(error)) failed++
        logError(`Sending the photo ${link} failed:`, error)
      } finally {
        stopTyping()
      }
    }
    if (failed < links.length) return
    const text = photosFailed(agency.officePhone)
    const channelMessageId = await channel.send(address, to, text)
    await db.insert(messages).values({ clientId, direction: 'out', channelMessageId, text, at: now() })
  }

  async function composeReply(
    { agency, client, agentId }: { agency: Agency; client: Client; agentId: string | null },
    unanswered: SavedMessage[],
  ): Promise<Extras & { text: string }> {
    const extras: Extras = { photoLinks: [], asksName: false }
    // Ordered by when they were answered, as a message can arrive while the reply to earlier ones is worked on.
    const earlier = await db
      .select({ direction: messages.direction, text: messages.text, at: messages.at })
      .from(messages)
      .where(and(eq(messages.clientId, client.id), or(eq(messages.direction, 'out'), isNotNull(messages.answeredAt))))
      .orderBy(desc(sql`coalesce(${messages.answeredAt}, ${messages.at})`), desc(messages.id))
      .limit(HISTORY_LIMIT)
    const isFirstReply = !earlier.some((m) => m.direction === 'out')
    if (unanswered.every((m) => m.text === null)) {
      const text = isFirstReply ? `Hi, I'm the automated assistant of ${agency.name}. ${ASK_TO_TYPE}` : ASK_TO_TYPE
      return { text, ...extras }
    }
    // Not counting a photo or voice note, as nothing was asked about the need then.
    const lastAt = earlier.find((m) => m.text !== null && m.text !== ASK_TO_TYPE)?.at
    const isReturning = lastAt !== undefined && now().getTime() - lastAt.getTime() > RETURNING_AFTER_MS
    const history = [...earlier.reverse(), ...unanswered].map(({ direction, text }) => ({
      from: direction === 'in' ? ('client' as const) : ('bot' as const),
      text: text ?? '(sent something other than text)',
    }))
    const areas = await findAreas(db, agency.id)
    const agent = agentId && agency.workingHours ? { hours: agency.workingHours, needsPhone: needsPhone(client) } : undefined
    const agentKnows = agent ? await recentAlerts(db, client.id, agent.hours, now()) : []
    const stopTyping = keepTyping(client)
    const text = await ai({
      instructions: instructionsFor(agency, areas, { isFirstReply, checkNeed: isReturning && client.need !== null, agent: agent && { ...agent, knows: agentKnows } }),
      history,
      tools: toolsFor({ db, client, areas, now: now(), extras, agent }),
      aboutClient: describeClient(client),
    }).finally(stopTyping)
    return { text: unanswered.some((m) => m.text === null) ? `${text}\n\n${ASK_TO_TYPE}` : text, ...extras }
  }

  const needsPhone = (client: Client) => channel.hasPhoneButton === true && client.phone === null

  /** Shown while the Agent waits for the phone number, and removed by the reply after it is shared. */
  async function phoneButton({ client, agency }: { client: Client; agency: Agency }) {
    if (!channel.hasPhoneButton || !agency.workingHours) return
    const requests = await recentAlerts(db, client.id, agency.workingHours, now())
    if (requests.length > 0) return client.phone === null ? 'show' : 'remove'
  }

  /** Shows that the Bot is typing until the returned function is called. A failure must not stop the reply. */
  function keepTyping(to: { channelClientId: string }) {
    const show = () => void channel.showTyping?.(to).catch((error) => logError('Showing typing failed:', error))
    show()
    const timer = setInterval(show, 4000) // it disappears after 5 seconds
    return () => clearInterval(timer)
  }

  /** Makes the messages unanswered again, so that the retried job replies to them. */
  async function release(messageIds: number[], replyId: number, notAskedName?: number) {
    // shortcut: gives up after 30 seconds without a database, leaving the messages marked as answered.
    // Ticket 11 (outages) should cover longer ones.
    const deadline = Date.now() + 30_000
    while (true) {
      try {
        return await transaction(db, async (tx) => {
          await tx.delete(messages).where(eq(messages.id, replyId))
          if (notAskedName) await tx.update(clients).set({ nameAskedAt: null }).where(eq(clients.id, notAskedName))
          await tx.update(messages).set({ answeredAt: null }).where(inArray(messages.id, messageIds))
        })
      } catch (error) {
        if (Date.now() > deadline) throw error
        await sleep(500)
      }
    }
  }

  await boss.work<{ clientId: number }>(queue, { pollingIntervalSeconds: 0.5, localConcurrency: REPLIES_AT_ONCE }, async ([job]) => {
    try {
      await reply(job!.data.clientId)
    } catch (error) {
      logError(`Replying to Client ${job!.data.clientId} failed:`, error)
      throw error
    }
  })
  return receive
}
