import { and, eq } from 'drizzle-orm'
import type { Channel } from './channel.ts'
import { transaction, type Database } from './db.ts'
import { agencies, agencyChannels } from './schema.ts'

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
