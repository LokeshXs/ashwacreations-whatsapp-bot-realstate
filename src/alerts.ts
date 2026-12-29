import { setTimeout as sleep } from 'node:timers/promises'
import { and, asc, eq, gt, isNotNull, isNull, lte } from 'drizzle-orm'
import type { Channel } from './channel.ts'
import { transaction, type Database, type Transaction } from './db.ts'
import { describeClient } from './leads.ts'
import { logError } from './log.ts'
import { agencies, agencyChannels, alerts, clients, listings, type alertReason } from './schema.ts'

/** The same hours on each of these days, in India time. */
export type WorkingHours = {
  /** 0 is Sunday. */
  days: number[]
  /** As in 09:30. */
  opensAt: string
  closesAt: string
}

type AlertReason = (typeof alertReason.enumValues)[number]

const REASONS: Record<AlertReason, string> = {
  person: 'wants to talk to a person',
  visit: 'wants to visit a home',
  price: 'wants to negotiate the price',
  loan: 'wants loan advice',
  no_answer: "accepted the Bot's offer of an Agent, as it could not help",
  complaint: 'is upset or complaining',
}

const DAY_MS = 24 * 3600_000
/** Gives the Client time to share the phone number or name that we just asked for. */
const DETAILS_WAIT_MS = 3 * 60_000
const RETRY_MS = 60_000
const CHECK_EVERY_MS = 1000

// India has one time zone, without summer time.
const INDIA_OFFSET_MS = 5.5 * 3600_000

/** A date whose UTC fields show the time in India. */
export const indiaTime = (at: Date) => new Date(at.getTime() + INDIA_OFFSET_MS)

/** This time if it is within working hours, or else when they next start. */
function nextWorkingTime({ days, opensAt, closesAt }: WorkingHours, at: Date): Date {
  const [date, time] = indiaTime(at).toISOString().split('T') as [string, string]
  const today = new Date(`${date}T${opensAt}:00+05:30`)
  const isWorkingDay = (opening: Date) => days.includes(indiaTime(opening).getUTCDay())
  if (isWorkingDay(today) && time >= opensAt && time < closesAt) return at
  let opening = today
  while (opening <= at || !isWorkingDay(opening)) opening = new Date(opening.getTime() + DAY_MS)
  return opening
}

/** When the Agent will contact the Client, in words. */
function describeContact(alertDueAt: Date, hours: WorkingHours, now: Date) {
  // Once the alert is sent, the Agent can call at any time while the Agency is open.
  const dueAt = alertDueAt > now ? alertDueAt : nextWorkingTime(hours, now)
  if (dueAt.getTime() - now.getTime() <= DETAILS_WAIT_MS) return 'shortly'
  const format = (options: Intl.DateTimeFormatOptions) => dueAt.toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', ...options })
  const day = `${format({ weekday: 'long' })}, ${format({ day: 'numeric', month: 'long' })}`
  const indiaDay = (at: Date) => Math.floor(indiaTime(at).getTime() / DAY_MS)
  const daysAway = indiaDay(dueAt) - indiaDay(now)
  const when = daysAway === 0 ? `today (${day})` : daysAway === 1 ? `tomorrow (${day})` : `on ${day}`
  return `${when}, some time after ${format({ hour: 'numeric', minute: '2-digit', hour12: true })}`
}

/**
 * Saves an alert for the Agent, unless the same one was requested in the past 24 hours. Returns when the Agent will
 * contact the Client, in words.
 */
export async function requestAlert(
  db: Database,
  request: { clientId: number; reason: AlertReason; listingId: number | null },
  hours: WorkingHours,
  { now, waitForDetails }: { now: Date; waitForDetails: boolean },
) {
  return transaction(db, async (tx) => {
    // So that two requests in one AI answer are handled one after the other.
    await tx.select({ id: clients.id }).from(clients).where(eq(clients.id, request.clientId)).for('update')
    const [earlier] = await tx
      .select({ dueAt: alerts.dueAt })
      .from(alerts)
      .where(
        and(
          recentFor(request.clientId, now),
          eq(alerts.reason, request.reason),
          request.listingId === null ? isNull(alerts.listingId) : eq(alerts.listingId, request.listingId),
        ),
      )
    if (earlier) return describeContact(earlier.dueAt, hours, now)
    const opening = nextWorkingTime(hours, now)
    const afterWait = new Date(now.getTime() + DETAILS_WAIT_MS)
    const canWait = waitForDetails && opening <= now && nextWorkingTime(hours, afterWait) <= afterWait
    const dueAt = canWait ? afterWait : opening
    await tx.insert(alerts).values({ ...request, requestedAt: now, dueAt })
    return describeContact(dueAt, hours, now)
  })
}

/** Counted from when the alert is due, as that can be days after the request. */
const recentFor = (clientId: number, now: Date) =>
  and(eq(alerts.clientId, clientId), gt(alerts.dueAt, new Date(now.getTime() - DAY_MS)))

/** What the Agent was asked to do for this Client in the past 24 hours, and when they will, in words. */
export async function recentAlerts(db: Database, clientId: number, hours: WorkingHours, now: Date) {
  const recent = await db
    .select({ reason: alerts.reason, dueAt: alerts.dueAt, code: listings.code })
    .from(alerts)
    .leftJoin(listings, eq(listings.id, alerts.listingId))
    .where(recentFor(clientId, now))
    .orderBy(asc(alerts.id))
  return recent.map(({ reason, dueAt, code }) => `${REASONS[reason]}${code ? ` (${code})` : ''}: will contact them ${describeContact(dueAt, hours, now)}`)
}

/** Sends the past day's alerts again, now that the Client has shared their phone number. */
export async function resendAlerts(tx: Transaction, clientId: number, now: Date) {
  const [agency] = await tx
    .select({ workingHours: agencies.workingHours })
    .from(clients)
    .innerJoin(agencies, eq(agencies.id, clients.agencyId))
    .where(eq(clients.id, clientId))
  if (!agency?.workingHours) return
  // Waits for an alert that is being sent right now, as it went without the number.
  await tx.select({ id: alerts.id }).from(alerts).where(recentFor(clientId, now)).for('update')
  await tx
    .update(alerts)
    .set({ sentAt: null, dueAt: nextWorkingTime(agency.workingHours, now) })
    .where(and(recentFor(clientId, now), isNotNull(alerts.sentAt)))
}

/** Sends alerts when they are due, until the returned function is called. */
export function startAlerts(db: Database, channel: Channel, now: () => Date) {
  const stopping = new AbortController()

  /** Returns false if none was due. */
  const sendNext = () =>
    transaction(db, async (tx) => {
      const [due] = await tx
        .select({
          id: alerts.id,
          reason: alerts.reason,
          client: clients,
          home: { code: listings.code, area: listings.area, city: listings.city },
          address: agencyChannels.address,
          agentId: agencyChannels.agentId,
          hours: agencies.workingHours,
        })
        .from(alerts)
        .innerJoin(clients, eq(clients.id, alerts.clientId))
        .innerJoin(agencies, eq(agencies.id, clients.agencyId))
        .innerJoin(agencyChannels, and(eq(agencyChannels.agencyId, agencies.id), eq(agencyChannels.channel, clients.channel)))
        .leftJoin(listings, eq(listings.id, alerts.listingId))
        .where(
          and(eq(clients.channel, channel.name), isNull(alerts.sentAt), lte(alerts.dueAt, now()), isNotNull(agencyChannels.agentId)),
        )
        .orderBy(asc(alerts.dueAt))
        .limit(1)
        // Held while sending, so that a phone number shared meanwhile is seen as coming after the alert.
        .for('update', { of: alerts })
      if (!due) return false
      const update = (values: Partial<typeof alerts.$inferInsert>) => tx.update(alerts).set(values).where(eq(alerts.id, due.id))

      // Overdue since before closing time, such as after an outage.
      const workingTime = nextWorkingTime(due.hours!, now())
      if (workingTime > now()) {
        await update({ dueAt: workingTime })
        return true
      }
      const { client, home } = due
      const text = [
        `A client ${REASONS[due.reason]}.`,
        home && `Home: ${home.code}, ${home.area}, ${home.city}`,
        describeClient(client),
        client.phone ? `Phone: +${client.phone}` : 'Phone: not shared',
        !client.phone && client.username && `Telegram: @${client.username}`,
      ]
        .filter(Boolean)
        .join('\n')
      try {
        // shortcut: on WhatsApp this only works within 24 hours of the Agent's last message, until ticket 14 adds the template.
        await channel.send(due.address, { channelClientId: due.agentId!, phone: due.agentId }, text)
        await update({ sentAt: now() })
      } catch (error) {
        // It may have arrived, but a repeated alert is better than a missing one.
        logError(`Sending alert ${due.id} failed, trying again in a minute:`, error)
        await update({ dueAt: nextWorkingTime(due.hours!, new Date(now().getTime() + RETRY_MS)) })
      }
      return true
    })

  const running = (async () => {
    while (!stopping.signal.aborted) {
      const sent = await sendNext().catch((error) => logError('Checking for alerts failed:', error))
      if (!sent) await sleep(CHECK_EVERY_MS, undefined, { signal: stopping.signal }).catch(() => {})
    }
  })()
  return async () => {
    stopping.abort()
    await running
  }
}
