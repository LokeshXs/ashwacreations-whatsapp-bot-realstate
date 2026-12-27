import { setTimeout as sleep } from 'node:timers/promises'
import { and, eq, isNull, sql } from 'drizzle-orm'
import { fromDrizzle, type PgBoss } from 'pg-boss'
import { findAgencyId } from './agencies.ts'
import { NotSentError, type Channel, type IncomingMessage } from './channel.ts'
import { transaction, type Database } from './db.ts'
import { logError } from './log.ts'
import { agencyChannels, clients, messages } from './schema.ts'

export const FIXED_REPLY = 'Thanks for your message! We have received it and will get back to you soon.'

/** Saves Clients' messages and answers them in background jobs. */
export async function startConversations(db: Database, boss: PgBoss, channel: Channel, now: () => Date) {
  // One queue per channel, so that switching channel doesn't send one channel's replies through the other.
  const queue = `reply-${channel.name}`
  // A job cut off by losing the database restarts when it expires. That must be longer than a send plus `release`.
  await boss.createQueue(queue, { retryLimit: 10, retryDelay: 1, retryBackoff: true, expireInSeconds: 60 })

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
    // Recorded before sending, so that a retry can't send it twice.
    const claimed = await transaction(db, async (tx) => {
      const [message] = await tx
        .update(messages)
        .set({ answeredAt: now() })
        .where(and(eq(messages.id, messageId), isNull(messages.answeredAt)))
        .returning({ clientId: messages.clientId })
      if (!message) return
      const [client] = await tx
        .select({ channelClientId: clients.channelClientId, phone: clients.phone, address: agencyChannels.address })
        .from(clients)
        .innerJoin(agencyChannels, and(eq(agencyChannels.agencyId, clients.agencyId), eq(agencyChannels.channel, clients.channel)))
        .where(eq(clients.id, message.clientId))
      const [saved] = await tx
        .insert(messages)
        .values({ clientId: message.clientId, direction: 'out', text: FIXED_REPLY, at: now() })
        .returning({ id: messages.id })
      return { to: client!, replyId: saved!.id }
    })
    if (!claimed) return

    const { to, replyId } = claimed
    let channelMessageId
    try {
      channelMessageId = await channel.send(to.address, to, FIXED_REPLY)
    } catch (error) {
      // After any other error the reply may have arrived. A missing reply is better than a repeated one.
      if (error instanceof NotSentError) await release(messageId, replyId)
      throw error
    }
    await db.update(messages).set({ channelMessageId }).where(eq(messages.id, replyId))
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
