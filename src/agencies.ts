import { and, eq } from 'drizzle-orm'
import type { Channel } from './channel.ts'
import { transaction, type Database } from './db.ts'
import { findAreas } from './listings.ts'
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

/**
 * Replaces the Agency's groups of areas that are near each other, each as "Baner, Pune; Aundh, Pune".
 * Returns the areas where it has no homes to offer, as these may be misspelled.
 */
export async function setNearbyAreas(db: Database, name: string, groups: string[]) {
  const nearbyAreas = groups.map((group) => {
    const areas = group.split(';').map((area) => area.trim().replace(/\s+/g, ' ').replace(/ ?, ?/g, ', '))
    const wrong = areas.find((area) => !/^[^,].*, [^,]+$/.test(area))
    if (wrong !== undefined) throw new Error(`Write each area with its city, such as "Baner, Pune", not "${wrong}"`)
    if (areas.length < 2) throw new Error(`Give at least two areas that are near each other, not only "${group}"`)
    return areas
  })
  const [agency] = await db.update(agencies).set({ nearbyAreas }).where(eq(agencies.name, name)).returning()
  if (!agency) throw new Error(`There is no Agency named "${name}"`)
  return (await findAreas(db, agency)).withoutHomes
}
