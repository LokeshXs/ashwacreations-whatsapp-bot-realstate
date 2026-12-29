import { and, asc, desc, eq, gt, inArray, isNotNull, max, sql } from 'drizzle-orm'
import writeExcelFile, { type Row } from 'write-excel-file/node'
import { findAgencyByName } from './agencies.ts'
import { INDIA_OFFSET_MS } from './alerts.ts'
import type { Database } from './db.ts'
import { describeNeed } from './leads.ts'
import { alerts, clientListings, clients, listings, messages } from './schema.ts'

const WEEK_MS = 7 * 24 * 3600_000
const SAMPLE_SIZE = 50

/** Writes an Excel file with all of the Agency's Leads, and returns how many there are. */
export async function writeLeadsFile(db: Database, agencyName: string, path: string) {
  const agency = await findAgencyByName(db, agencyName)
  const lastMessages = db
    .select({ clientId: messages.clientId, at: max(messages.at).as('last_at') })
    .from(messages)
    .where(eq(messages.direction, 'in'))
    .groupBy(messages.clientId)
    .as('last_messages')
  const interests = db
    .select({ clientId: clientListings.clientId, codes: sql<string>`string_agg(${listings.code}, ', ' order by ${listings.code})`.as('codes') })
    .from(clientListings)
    .innerJoin(listings, eq(listings.id, clientListings.listingId))
    .groupBy(clientListings.clientId)
    .as('interests')
  const alerted = db
    .select({ clientId: alerts.clientId, sent: sql<boolean>`bool_or(${alerts.sentAt} is not null)`.as('sent') })
    .from(alerts)
    .groupBy(alerts.clientId)
    .as('alerted')
  const leads = await db
    .select({ client: clients, codes: interests.codes, lastAt: lastMessages.at, alertSent: alerted.sent })
    .from(clients)
    .innerJoin(lastMessages, eq(lastMessages.clientId, clients.id))
    .leftJoin(interests, eq(interests.clientId, clients.id))
    .leftJoin(alerted, eq(alerted.clientId, clients.id))
    .where(and(eq(clients.agencyId, agency.id), isNotNull(clients.leadSince)))
    .orderBy(desc(lastMessages.at))

  await writeSheet(path, [
    { title: 'Name', width: 20 },
    { title: 'Phone number', width: 18 },
    { title: 'Looking for', width: 50 },
    { title: 'Listings asked about', width: 25 },
    { title: 'Last message', width: 14 },
    { title: 'Agent alerted', width: 14 },
  ], leads.map(({ client, codes, lastAt, alertSent }) => [
    text(client.name),
    text(client.phone && `+${client.phone}`),
    text(client.need && describeNeed(client.need)),
    text(codes),
    { value: new Date(indiaTime(lastAt!).setUTCHours(0, 0, 0, 0)), format: 'd mmm yyyy' },
    // An alert waits for working hours, or for the Client's phone number.
    alertSent ? 'Yes' : alertSent === false ? 'Waiting' : 'No',
  ]))
  return leads.length
}

/**
 * Writes an Excel file with 50 random chats of the Agency from the past week, or all of them if there are fewer.
 * Returns how many there are.
 */
export async function writeChatSample(db: Database, agencyName: string, path: string, now: Date) {
  const agency = await findAgencyByName(db, agencyName)
  const inPastWeek = gt(messages.at, new Date(now.getTime() - WEEK_MS))
  const sample = db
    .select({ id: clients.id })
    .from(clients)
    .innerJoin(messages, eq(messages.clientId, clients.id))
    .where(and(eq(clients.agencyId, agency.id), eq(messages.direction, 'in'), inPastWeek))
    .groupBy(clients.id)
    .orderBy(sql`random()`)
    .limit(SAMPLE_SIZE)
  const lines = await db
    .select()
    .from(messages)
    .where(and(inArray(messages.clientId, sample), inPastWeek))
    .orderBy(asc(messages.clientId), asc(messages.id))

  const chats = [...new Set(lines.map(({ clientId }) => clientId))]
  await writeSheet(path, [
    { title: 'Chat', width: 8 },
    { title: 'Time', width: 22 },
    { title: 'From', width: 10 },
    { title: 'Message', width: 90 },
  ], lines.map((line) => [
    chats.indexOf(line.clientId) + 1,
    { value: indiaTime(line.at), format: 'd mmm yyyy h:mm AM/PM' },
    line.direction === 'in' ? 'Client' : 'Bot',
    text(line.text ?? '(not text, such as a photo or voice note)'),
  ]))
  return chats.length
}

async function writeSheet(path: string, columns: { title: string; width: number }[], rows: Row[]) {
  const header = columns.map(({ title }) => ({ value: title, fontWeight: 'bold' as const }))
  await writeExcelFile([header, ...rows], { columns, stickyRowsCount: 1 }).toFile(path)
}

/** The Text format ('@') stops Excel from turning a Client's "=..." into a formula, even when someone edits the cell. */
const text = (value: string | null) => (value ? { value, format: '@', wrap: true } : null)

/** Excel has no time zones, so the cell holds India's date and time. */
const indiaTime = (at: Date) => new Date(at.getTime() + INDIA_OFFSET_MS)
