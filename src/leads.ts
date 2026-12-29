import { eq, sql } from 'drizzle-orm'
import type { Database } from './db.ts'
import { rupees, type Listing } from './listings.ts'
import { clientListings, clients } from './schema.ts'

export type Client = typeof clients.$inferSelect

/** What a Client has told us so far about the home they want. */
export type SavedNeed = {
  offer: Listing['offer'] | null
  /** As in `findAreas`, or as the Client named them if the Agency has no homes there. */
  areas: string[]
  bedrooms: number[]
  /** In rupees, 'any' if the price doesn't matter to them, or null if they haven't said. */
  budget: number | 'any' | null
}

/** Replaces the Client's need, and makes them a Lead if they weren't one. */
export async function saveNeed(db: Database, clientId: number, need: SavedNeed, now: Date) {
  await db.update(clients).set({ need, leadSince: leadSince(now) }).where(eq(clients.id, clientId))
}

/** Saves that the Client asked about this Listing, and makes them a Lead if they weren't one. */
export async function saveInterest(db: Database, clientId: number, listingId: number, now: Date) {
  await db.insert(clientListings).values({ clientId, listingId }).onConflictDoNothing()
  await db.update(clients).set({ leadSince: leadSince(now) }).where(eq(clients.id, clientId))
}

const leadSince = (now: Date) => sql`coalesce(${clients.leadSince}, ${now.toISOString()}::timestamptz)`

export async function saveName(db: Database, clientId: number, name: string) {
  await db.update(clients).set({ name }).where(eq(clients.id, clientId))
}

/** What we have saved about the Client, in words. Undefined if nothing. */
export function describeClient({ name, need }: Pick<Client, 'name' | 'need'>) {
  const parts = [name && `Name: ${name}`, need && `Wants: ${describeNeed(need)}`].filter(Boolean)
  return parts.length > 0 ? parts.join('. ') : undefined
}

export function describeNeed({ offer, areas, bedrooms, budget }: SavedNeed) {
  return [
    offer && (offer === 'rent' ? 'to rent' : 'to buy'),
    bedrooms.length > 0 && `${bedrooms.join(' or ')} BHK`,
    areas.length > 0 && `in ${areas.join(' or ')}`,
    budget === 'any' ? 'at any price' : budget && `up to ${rupees(budget)}${offer === 'rent' ? ' per month' : ''}`,
  ]
    .filter(Boolean)
    .join(', ')
}
