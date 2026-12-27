import { and, eq, isNull, sql } from 'drizzle-orm'
import { fromDrizzle, type PgBoss } from 'pg-boss'
import { findAgencyId } from './agencies.ts'
import { NotSentError, type Channel, type IncomingMessage } from './channel.ts'
import type { Database } from './db.ts'
import { agencyChannels, clients, messages } from './schema.ts'

export const FIXED_REPLY = 'Thanks for your message! We have received it and will get back to you soon.'

/** Saves Clients' messages and answers them in background jobs. */
export async function startConversations(db: Database, boss: PgBoss, channel: Channel, now: () => Date) {
  // One queue per channel, so that switching channel doesn't send one channel's replies through the other.
  const queue = `reply-${channel.name}`
  await boss.createQueue(queue, { retryLimit: 10, retryDelay: 1, retryBackoff: true })

  async function receive(message: IncomingMessage) {
    await db.transaction(async (tx) => {
      const agencyId = await findAgencyId(tx, channel.name, message.address)
      if (agencyId === undefined) {
        console.warn(`Ignored a message to ${channel.name} ${message.address}, which belongs to no Agency`)
        return
      }
      const [client] = await tx
        .insert(clients)
        .values({ agencyId, channel: channel.name, channelClientId: message.clientId, phone: message.phone })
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
          channelMessageId: message.messageId,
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
    const claimed = await db.transaction(async (tx) => {
      const [message] = await tx
        .update(messages)
        .set({ answeredAt: now() })
        .where(and(eq(messages.id, messageId), isNull(messages.answeredAt)))
        .returning({ clientId: messages.clientId })
      if (!message) return
      const [client] = await tx
        .select({ clientId: clients.channelClientId, phone: clients.phone, address: agencyChannels.address })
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
      if (error instanceof NotSentError) {
        await db.transaction(async (tx) => {
          await tx.delete(messages).where(eq(messages.id, replyId))
          await tx.update(messages).set({ answeredAt: null }).where(eq(messages.id, messageId))
        })
      }
      throw error
    }
    await db.update(messages).set({ channelMessageId }).where(eq(messages.id, replyId))
  }

  await boss.work<{ messageId: number }>(queue, { pollingIntervalSeconds: 0.5 }, async ([job]) => reply(job!.data.messageId))
  return receive
}
