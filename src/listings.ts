import { isDeepStrictEqual } from 'node:util'
import { and, eq, inArray } from 'drizzle-orm'
import { transaction, type Database, type Transaction } from './db.ts'
import { agencies, homeType, listings, offer } from './schema.ts'

export type Listing = Omit<typeof listings.$inferSelect, 'id' | 'agencyId' | 'hidden'>

/** What people call each detail of a Listing. These are also the columns of the Agency's file. */
export const LABELS: Record<keyof Listing, string> = {
  code: 'Listing code',
  offer: 'Sale or rent',
  homeType: 'Home type',
  city: 'City',
  area: 'Area',
  bedrooms: 'Bedrooms (BHK)',
  price: 'Price or monthly rent',
  sizeSqFt: 'Size in sq ft',
  floor: 'Floor',
  furnishing: 'Furnishing',
  parking: 'Parking',
  deposit: 'Deposit (rent only)',
  availableFrom: 'Available from',
  notes: 'Notes',
  photoLinks: 'Photo links',
}
const FIELDS = Object.keys(LABELS) as (keyof Listing)[]

type Value = string | number | boolean | Date
/** A Listing as a person entered it, not checked yet. */
export type ListingInput = Partial<Record<keyof Listing, Value | null>>

/** Checks a Listing, however it was entered. Returns it, or everything that is wrong with it. */
export function checkListing(input: ListingInput): { listing: Listing } | { problems: string[] } {
  const problems: string[] = []
  const optional = <T>(field: keyof Listing, parse: (value: Value) => T): T | null => {
    const value = input[field]
    if (value === undefined || value === null || String(value).trim() === '') return null
    try {
      return parse(value)
    } catch (error) {
      problems.push(`${LABELS[field]} ${(error as Error).message}`)
      return null
    }
  }
  const required = <T>(field: keyof Listing, parse: (value: Value) => T): T => {
    const before = problems.length
    const value = optional(field, parse)
    if (value === null && problems.length === before) problems.push(`${LABELS[field]} is missing`)
    return value! // only null when there is a problem, and then it isn't returned
  }

  const listing: Listing = {
    code: required('code', parseCode),
    offer: required('offer', oneOf(offer.enumValues)),
    homeType: required('homeType', oneOf(homeType.enumValues)),
    city: required('city', parseText),
    area: required('area', parseText),
    bedrooms: required('bedrooms', parseBedrooms),
    price: required('price', parseRupees),
    sizeSqFt: optional('sizeSqFt', (value) => parseNumber(value, 1, 1_000_000)),
    floor: optional('floor', parseText),
    furnishing: optional('furnishing', parseText),
    parking: optional('parking', parseText),
    deposit: optional('deposit', (value) => (Number(value) === 0 ? 0 : parseRupees(value))),
    availableFrom: optional('availableFrom', (value) => (value instanceof Date ? value.toISOString().slice(0, 10) : parseText(value))),
    notes: optional('notes', (value) => (typeof value === 'string' ? value.trim() : parseText(value))),
    photoLinks: optional('photoLinks', parseLinks) ?? [],
  }
  if (listing.offer === 'sale' && listing.deposit) problems.push(`${LABELS.deposit} must be blank for a home for sale`)
  return problems.length > 0 ? { problems } : { listing }
}

/** Capitals, so that "a-101" is the same home as "A-101". */
export const parseCode = (value: Value) => parseText(value).toUpperCase()

function parseText(value: Value) {
  // Excel turns text such as "3/10" into a date.
  if (value instanceof Date) throw new Error('is a date. If it should be text, format the cell as text and type it again')
  if (typeof value === 'boolean') return value ? 'Yes' : 'No'
  return String(value).trim().replace(/\s+/g, ' ')
}

const oneOf = <T extends string>(options: readonly T[]) => (value: Value) => {
  const option = options.find((o) => o === String(value).trim().toLowerCase())
  if (!option) throw new Error(`must be ${options.join(' or ')}, not "${value}"`)
  return option
}

function parseNumber(value: Value, min: number, max: number) {
  const number = typeof value === 'string' ? Number(value.replace(/[₹,\s]/g, '') || NaN) : value
  if (typeof number !== 'number' || !(number >= min && number <= max)) {
    throw new Error(`must be a number from ${min} to ${max}, not "${value}"`)
  }
  return Math.round(number)
}

function parseRupees(value: Value) {
  try {
    // Under 1000 it is most likely in lakhs or thousands, and Clients would be told a wrong price.
    return parseNumber(value, 1000, 100_000_000_000)
  } catch {
    throw new Error(`must be the full amount in rupees, such as 4500000, not "${value}"`)
  }
}

function parseBedrooms(value: Value) {
  const number = Number(String(value).replace(/\s*bhk\s*$/i, ''))
  if (!(number >= 0.5 && number <= 50 && Number.isInteger(number * 2))) throw new Error(`must be a number such as 2 or 2.5, not "${value}"`)
  return number
}

function parseLinks(value: Value) {
  // A comma can also be part of a link.
  const links = String(value).trim().split(/,?\s+|,(?=https?:)/i)
  const wrong = links.find((link) => !/^https?:/i.test(link) || !URL.canParse(link))
  if (wrong !== undefined) throw new Error(`must be links that start with https://, not "${wrong}"`)
  return links
}

/** What replacing an Agency's Listings would do. */
export type Changes = {
  added: Listing[]
  changed: { from: Listing; to: Listing }[]
  /** Hidden before, and in the new list again. */
  shownAgain: Listing[]
  hidden: Listing[]
}

/** Compares the Agency's complete new list of homes with its saved Listings. */
export async function findChanges(db: Pick<Database, 'select'>, agencyId: number, newList: Listing[]): Promise<Changes> {
  const saved = await db.select().from(listings).where(eq(listings.agencyId, agencyId)).orderBy(listings.code)
  const savedByCode = new Map(saved.map(({ id, agencyId, ...rest }) => [rest.code, rest]))
  const changes: Changes = { added: [], changed: [], shownAgain: [], hidden: [] }
  for (const to of newList) {
    const old = savedByCode.get(to.code)
    savedByCode.delete(to.code)
    if (!old) {
      changes.added.push(to)
      continue
    }
    const { hidden, ...from } = old
    if (hidden) changes.shownAgain.push(to)
    else if (changedFields(from, to).length > 0) changes.changed.push({ from, to })
  }
  for (const { hidden, ...missing } of savedByCode.values()) if (!hidden) changes.hidden.push(missing)
  return changes
}

export const changedFields = (from: Listing, to: Listing) => FIELDS.filter((field) => !isDeepStrictEqual(from[field], to[field]))

/** Makes the changes from `findChanges`, all or none. */
export async function applyChanges(db: Database, agencyId: number, newList: Listing[], confirmed: Changes) {
  await transaction(db, async (tx) => {
    await tx.select({ id: agencies.id }).from(agencies).where(eq(agencies.id, agencyId)).for('update') // one import at a time
    if (!isDeepStrictEqual(await findChanges(tx, agencyId, newList), confirmed)) {
      throw new Error("The Agency's Listings were changed by someone else meanwhile. Run the import again")
    }
    for (const listing of [...confirmed.added, ...confirmed.changed.map((c) => c.to), ...confirmed.shownAgain]) {
      await saveListing(tx, agencyId, listing)
    }
    const missing = confirmed.hidden.map((l) => l.code)
    await tx.update(listings).set({ hidden: true }).where(and(eq(listings.agencyId, agencyId), inArray(listings.code, missing)))
  })
}

/** Adds a checked Listing, or replaces the Agency's Listing with the same code. */
export async function saveListing(tx: Transaction, agencyId: number, listing: Listing) {
  const values = { ...listing, agencyId, hidden: false }
  await tx.insert(listings).values(values).onConflictDoUpdate({ target: [listings.agencyId, listings.code], set: values })
}
