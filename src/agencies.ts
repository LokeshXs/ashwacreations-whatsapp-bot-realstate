import { and, eq, sql } from 'drizzle-orm'
import type { WorkingHours } from './alerts.ts'
import type { Channel } from './channel.ts'
import { transaction, type Database } from './db.ts'
import { agencies, agencyChannels, clients } from './schema.ts'

export type Agency = typeof agencies.$inferSelect

/** Connects a bot or number to the Agency with this name, creating the Agency if it's new. */
export async function addAgency(db: Database, name: string, channel: Channel['name'], address: string) {
  await transaction(db, async (tx) => {
    await tx.insert(agencies).values({ name }).onConflictDoNothing()
    const [agency] = await tx.select().from(agencies).where(eq(agencies.name, name))
    await tx.insert(agencyChannels).values({ channel, address, agencyId: agency!.id })
  })
}

export async function setAgencyFacts(db: Database, name: string, officePhone: string, facts: string) {
  const updated = await db.update(agencies).set({ officePhone, facts }).where(eq(agencies.name, name)).returning()
  if (updated.length === 0) throw new Error(`There is no Agency named "${name}"`)
}

const DAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat']

/** Reads days such as "Mon,Tue,Sat" and times such as "10:00". */
export function parseWorkingHours(days: string, opensAt: string, closesAt: string): WorkingHours {
  const numbers = days.split(',').map((day) => DAYS.indexOf(day.trim().toLowerCase()))
  if (numbers.includes(-1)) throw new Error(`The working days must look like Mon,Tue,Wed, not "${days}"`)
  for (const time of [opensAt, closesAt]) {
    if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) throw new Error(`A time must look like 09:30 or 19:00, not "${time}"`)
  }
  if (opensAt >= closesAt) throw new Error('The opening time must be before the closing time')
  return { days: numbers, opensAt, closesAt }
}

/** Sets who gets the Agency's alerts, and when. A Telegram @username works once its owner has messaged the Bot. */
export async function setAgent(db: Database, name: string, channel: Channel['name'], agent: string, workingHours: WorkingHours) {
  const agency = await findAgencyByName(db, name)
  const agentId = agent.startsWith('@') ? await findByUsername(db, agency.id, agent.slice(1)) : agent
  if (!/^\d+$/.test(agentId)) throw new Error(`The Agent must be a Telegram @username or ID, or a WhatsApp number in digits only, not "${agent}"`)
  await transaction(db, async (tx) => {
    const updated = await tx
      .update(agencyChannels)
      .set({ agentId })
      .where(and(eq(agencyChannels.agencyId, agency.id), eq(agencyChannels.channel, channel)))
      .returning()
    if (updated.length === 0) throw new Error(`${name} is not connected to ${channel}`)
    await tx.update(agencies).set({ workingHours }).where(eq(agencies.id, agency.id))
  })
}

async function findByUsername(db: Database, agencyId: number, username: string) {
  const found = await db
    .select({ id: clients.channelClientId })
    .from(clients)
    .where(and(eq(clients.agencyId, agencyId), eq(sql`lower(${clients.username})`, username.toLowerCase())))
  if (found.length === 0) throw new Error(`@${username} must first open the Bot in Telegram, press Start, and get a reply`)
  // A username can pass from one person to another.
  if (found.length > 1) throw new Error(`Several people have used @${username}. Give the Agent's numeric Telegram ID instead`)
  return found[0]!.id
}

export async function findAgencyId(db: Pick<Database, 'select'>, channel: Channel['name'], address: string) {
  const [row] = await db
    .select({ agencyId: agencyChannels.agencyId })
    .from(agencyChannels)
    .where(and(eq(agencyChannels.channel, channel), eq(agencyChannels.address, address)))
  return row?.agencyId
}

export async function findAgencyByName(db: Pick<Database, 'select'>, name: string) {
  const [agency] = await db.select().from(agencies).where(eq(agencies.name, name))
  if (!agency) throw new Error(`There is no Agency named "${name}"`)
  return agency
}
