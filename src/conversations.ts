import { setTimeout as sleep } from 'node:timers/promises'
import { and, desc, eq, isNotNull, isNull, lt, or, sql } from 'drizzle-orm'
import { fromDrizzle, type PgBoss } from 'pg-boss'
import { findAgencyId, type Agency } from './agencies.ts'
import type { Ai } from './ai.ts'
import { NotSentError, type Channel, type IncomingMessage } from './channel.ts'
import { transaction, type Database } from './db.ts'
import { instructionsFor } from './instructions.ts'
import { logError } from './log.ts'
import { agencies, agencyChannels, clients, messages } from './schema.ts'

// There is no text to tell the Client's language from, so it is in English and Hinglish.
export const ASK_TO_TYPE =
  'I can only read text for now. Please type your question. / Main abhi sirf text padh sakta hoon, kripya apna sawaal type karein.'

/** Keeps the size and cost of an AI call steady in a long chat. */
const HISTORY_LIMIT = 50

/** Saves Clients' messages and answers them in background jobs. */
export async function startConversations(db: Database, boss: PgBoss, channel: Channel, ai: Ai, now: () => Date) {
  // One queue per channel, so that switching channel doesn't send one channel's replies through the other.
  const queue = `reply-${channel.name}`
  // A job cut off by losing the database restarts when it expires. That must be longer than an AI call, a send and `release`.
  const options = { retryLimit: 10, retryDelay: 1, retryBackoff: true, expireInSeconds: 90 }
  await boss.createQueue(queue, options)
  await boss.updateQueue(queue, options) // createQueue leaves an existing queue as it is

  async function receive(message: IncomingMessage) {
    await transaction(db, async (tx) => {
      const agencyId = await findAgencyId(tx, channel.name, message.address)
      if (agencyId === undefined) {
        console.warn(`Ignored a message to ${channel.name} ${message.address}, which belongs to no Agency`)
        return
      }
      const [client] = await tx
        .insert(clients)
        .values({ agencyId, channel: channel.name, channelClientId: message.channelClientId, phone: message.phone })
        .onConflictDoUpdate({
          target: [clients.agencyId, clients.channel, clients.channelClientId],
          set: { phone: sql`coalesce(excluded.phone, ${clients.phone})` },
        })
        .returning({ id: clients.id })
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
      if (saved) await boss.send(queue, { messageId: saved.id }, { db: fromDrizzle(tx, sql) })
    })
  }

  async function reply(messageId: number) {
    const [message] = await db
      .select({
        clientId: messages.clientId,
        text: messages.text,
        answeredAt: messages.answeredAt,
        to: { channelClientId: clients.channelClientId, phone: clients.phone },
        address: agencyChannels.address,
        agency: agencies,
      })
      .from(messages)
      .innerJoin(clients, eq(clients.id, messages.clientId))
      .innerJoin(agencies, eq(agencies.id, clients.agencyId))
      .innerJoin(agencyChannels, and(eq(agencyChannels.agencyId, clients.agencyId), eq(agencyChannels.channel, clients.channel)))
      .where(eq(messages.id, messageId))
    if (!message || message.answeredAt) return
    const text = await composeReply(messageId, message)

    // Recorded before sending, so that a retry can't send it twice.
    const replyId = await transaction(db, async (tx) => {
      const [unanswered] = await tx
        .update(messages)
        .set({ answeredAt: now() })
        .where(and(eq(messages.id, messageId), isNull(messages.answeredAt)))
        .returning({ id: messages.id })
      if (!unanswered) return
      const [saved] = await tx
        .insert(messages)
        .values({ clientId: message.clientId, direction: 'out', text, at: now() })
        .returning({ id: messages.id })
      return saved!.id
    })
    if (replyId === undefined) return

    let channelMessageId
    try {
      channelMessageId = await channel.send(message.address, message.to, text)
    } catch (error) {
      // After any other error the reply may have arrived. A missing reply is better than a repeated one.
      if (error instanceof NotSentError) await release(messageId, replyId)
      throw error
    }
    await db.update(messages).set({ channelMessageId }).where(eq(messages.id, replyId))
  }

  async function composeReply(messageId: number, message: { clientId: number; text: string | null; agency: Agency }) {
    // Later messages get their own reply, so they are left out unless this is a retry and they already had it.
    const earlier = await db
      .select({ direction: messages.direction, text: messages.text })
      .from(messages)
      .where(
        and(
          eq(messages.clientId, message.clientId),
          or(eq(messages.direction, 'out'), lt(messages.id, messageId), isNotNull(messages.answeredAt)),
        ),
      )
      .orderBy(desc(messages.id))
      .limit(HISTORY_LIMIT)
    const isFirstReply = !earlier.some((m) => m.direction === 'out')
    if (message.text === null) {
      return isFirstReply ? `Hi, I'm the automated assistant of ${message.agency.name}. ${ASK_TO_TYPE}` : ASK_TO_TYPE
    }
    const history = earlier.reverse().map(({ direction, text }) => ({
      from: direction === 'in' ? ('client' as const) : ('bot' as const),
      text: text ?? '(sent something other than text)',
    }))
    return ai({
      instructions: instructionsFor(message.agency, isFirstReply),
      history: [...history, { from: 'client', text: message.text }],
    })
  }

  /** Makes the message unanswered again, so that the retried job replies to it. */
  async function release(messageId: number, replyId: number) {
    // shortcut: gives up after 30 seconds without a database, leaving the message marked as answered.
    // Ticket 11 (outages) should cover longer ones.
    const deadline = Date.now() + 30_000
    while (true) {
      try {
        return await transaction(db, async (tx) => {
          await tx.delete(messages).where(eq(messages.id, replyId))
          await tx.update(messages).set({ answeredAt: null }).where(eq(messages.id, messageId))
        })
      } catch (error) {
        if (Date.now() > deadline) throw error
        await sleep(500)
      }
    }
  }

  await boss.work<{ messageId: number }>(queue, { pollingIntervalSeconds: 0.5 }, async ([job]) => {
    try {
      await reply(job!.data.messageId)
    } catch (error) {
      logError(`Replying to message ${job!.data.messageId} failed:`, error)
      throw error
    }
  })
  return receive
}
