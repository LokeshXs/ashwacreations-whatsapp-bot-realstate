import { isDeepStrictEqual } from 'node:util'
import { and, eq, getTableColumns, inArray, lte, sql } from 'drizzle-orm'
import type { Agency } from './agencies.ts'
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
/** In rupees. Less is most likely in lakhs or thousands, and Clients would be told a wrong price. */
export const MIN_PRICE = { sale: 100_000, rent: 1000 }
export const BEDROOMS = { min: 0.5, max: 50 }
const FIELDS = Object.keys(LABELS) as (keyof Listing)[]

type Value = string | number | boolean | Date
/** A Listing as a person entered it, not checked yet. */
export type ListingInput = Partial<Record<keyof Listing, Value | null>>

const PLACEHOLDERS = ['', '-', '--', '?', 'na', 'n/a', 'tbd']
export const isBlank = (value: Value | null | undefined) =>
  value === null || value === undefined || PLACEHOLDERS.includes(String(value).trim().toLowerCase())

/** Checks a Listing, however it was entered. Returns it, or everything that is wrong with it. */
export function checkListing(input: ListingInput): { listing: Listing } | { problems: string[] } {
  const problems: string[] = []
  const optional = <T>(field: keyof Listing, parse: (value: Value) => T): T | null => {
    const value = input[field]
    if (value === undefined || value === null || isBlank(value)) return null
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
    availableFrom: optional('availableFrom', parseAvailableFrom),
    notes: optional('notes', (value) => (typeof value === 'string' ? value.trim() : parseText(value))),
    photoLinks: optional('photoLinks', parseLinks) ?? [],
  }
  if (listing.offer === 'sale' && listing.price && listing.price < MIN_PRICE.sale) {
    problems.push(`${LABELS.price} must be the full amount in rupees, and ${listing.price} is too low for a sale`)
  }
  if (listing.offer === 'sale' && listing.deposit) problems.push(`${LABELS.deposit} must be blank for a home for sale`)
  return problems.length > 0 ? { problems } : { listing }
}

/** "a-101" is the same home as "A-101", and invisible characters from copying text don't make it another one. */
export const parseCode = (value: Value) => parseText(value).replace(/[\0\u200b-\u200d\u2060]/g, '').toUpperCase()

function parseText(value: Value) {
  // Excel turns text such as "3/10" into a date.
  if (value instanceof Date) throw new Error('must be text, but is a date. In Excel, format the cell as text and type it again')
  if (typeof value === 'boolean') return value ? 'Yes' : 'No'
  return String(value).trim().replace(/\s+/g, ' ')
}

const oneOf = <T extends string>(options: readonly T[]) => (value: Value) => {
  const option = options.find((o) => o === String(value).trim().toLowerCase())
  if (!option) throw new Error(`must be ${options.join(' or ')}, not "${value}"`)
  return option
}

function parseNumber(value: Value, min: number, max: number) {
  let number = value
  if (typeof value === 'string') {
    // One number only, as in 4500000, 45,00,000 or ₹4,500,000.
    const digits = /^(?:₹|rs\.?)?\s*(\d+|\d{1,3}(?:,\d{2,3})*,\d{3})(?:\.\d+)?$/i.exec(value.trim())?.[1]
    number = digits ? Number(digits.replaceAll(',', '')) : NaN
  }
  if (typeof number !== 'number' || !(number >= min && number <= max)) {
    throw new Error(`must be a number from ${min} to ${max}, not "${value}"`)
  }
  return Math.round(number)
}

function parseRupees(value: Value) {
  try {
    return parseNumber(value, MIN_PRICE.rent, 100_000_000_000)
  } catch {
    throw new Error(`must be the full amount in rupees, such as 4500000, not "${value}"`)
  }
}

function parseAvailableFrom(value: Value) {
  if (value instanceof Date) return value.toISOString().slice(0, 10)
  const text = parseText(value)
  // 05/01/2027 could be January or May, and a bare number is a date that lost its format.
  if (/^\d+$|^\d{1,2}[/.-]\d{1,2}[/.-]\d{2,4}$/.test(text)) throw new Error(`must be a date such as 5 Jan 2027, or a word, not "${text}"`)
  return text
}

function parseBedrooms(value: Value) {
  const number = Number(String(value).replace(/\s*bhk\s*$/i, ''))
  if (!(number >= BEDROOMS.min && number <= BEDROOMS.max && Number.isInteger(number * 2))) throw new Error(`must be a number such as 2 or 2.5, not "${value}"`)
  return number
}

function parseLinks(value: Value) {
  // A comma or semicolon can also be part of a link.
  const links = String(value).trim().split(/[,;]?\s+|[,;](?=https?:)/i)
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

export type Need = {
  offer: Listing['offer']
  /** As named by `findAreas`. */
  areas: string[]
  bedrooms: number[]
  /** The most the Client would pay, in rupees. Null for any price. */
  budget: number | null
}

const areaName = ({ area, city }: Pick<Listing, 'area' | 'city'>) => `${area}, ${city}`
/** Agencies don't always type an area the same way. */
const comparable = (area: string) => area.toLowerCase().replace(/\s*,\s*/g, ',')
const isSameArea = (a: string, b: string) => comparable(a) === comparable(b)
export const includesArea = (areas: string[], area: string) => areas.some((other) => isSameArea(other, area))

const withoutRepeats = (areas: string[]) =>
  areas.filter((area, i) => areas.findIndex((other) => isSameArea(area, other)) === i)

/** `withoutHomes` are the other areas that the Agency listed as nearby. */
export type Areas = { withHomes: string[]; withoutHomes: string[] }

/** The areas a Client can ask for, with their city as two cities can have the same area. */
export async function findAreas(db: Pick<Database, 'selectDistinct'>, agency: Pick<Agency, 'id' | 'nearbyAreas'>): Promise<Areas> {
  const rows = await db
    .selectDistinct({ area: listings.area, city: listings.city })
    .from(listings)
    .where(and(eq(listings.agencyId, agency.id), eq(listings.hidden, false)))
    .orderBy(listings.city, listings.area)
  const withHomes = withoutRepeats(rows.map(areaName))
  const others = agency.nearbyAreas.flat().filter((area) => !includesArea(withHomes, area))
  return { withHomes, withoutHomes: withoutRepeats(others) }
}

const { id: _id, agencyId: _agencyId, hidden: _hidden, ...listingColumns } = getTableColumns(listings)

/** The Agency's homes that match everything the Client wants, cheapest first. */
export async function searchListings(db: Pick<Database, 'select'>, agencyId: number, need: Need): Promise<Listing[]> {
  const rows = await db
    .select(listingColumns)
    .from(listings)
    .where(
      and(
        eq(listings.agencyId, agencyId),
        eq(listings.hidden, false),
        eq(listings.offer, need.offer),
        inArray(listings.bedrooms, need.bedrooms),
        need.budget === null ? undefined : lte(listings.price, need.budget),
      ),
    )
    .orderBy(listings.price, listings.code)
  return rows.filter((home) => includesArea(need.areas, areaName(home)))
}

/** A home, and the one way in which it differs from what the Client wants. */
export type ClosestOption = { home: Listing } & ({ nearbyArea: string } | { overBudgetBy: number })

/**
 * For when no home matches: those that differ in one way, cheapest first. They are either up to 10% over budget,
 * or in an area that the Agency listed as near a wanted one.
 */
export async function findClosest(
  db: Pick<Database, 'select'>,
  agency: Pick<Agency, 'id' | 'nearbyAreas'>,
  need: Need,
): Promise<ClosestOption[]> {
  const isWanted = (area: string) => includesArea(need.areas, area)
  const nearby = agency.nearbyAreas.filter((group) => group.some(isWanted)).flat().filter((area) => !isWanted(area))
  const inNearbyAreas = await searchListings(db, agency.id, { ...need, areas: nearby })
  const { budget } = need
  const overBudget =
    budget === null ? [] : await searchListings(db, agency.id, { ...need, budget: Math.floor((budget * 11) / 10) })
  return [
    ...inNearbyAreas.map((home) => ({ home, nearbyArea: areaName(home) })),
    ...overBudget.map((home) => ({ home, overBudgetBy: home.price - budget! })),
  ].sort((a, b) => a.home.price - b.home.price)
}

/** The Agency's Listing with this code, even if it's hidden. "A101" finds A-101, unless it could be another home too. */
export async function findListing(db: Pick<Database, 'select'>, agencyId: number, code: string) {
  const found = await db
    .select({ listing: listingColumns, hidden: listings.hidden })
    .from(listings)
    .where(
      and(
        eq(listings.agencyId, agencyId),
        eq(sql`regexp_replace(${listings.code}, '[[:space:]_/.-]', '', 'g')`, code.replace(/[\s_/.-]/g, '')),
      ),
    )
  return found.find(({ listing }) => listing.code === code) ?? (found.length === 1 ? found[0] : undefined)
}
