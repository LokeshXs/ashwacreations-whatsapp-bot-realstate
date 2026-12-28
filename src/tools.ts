import { z } from 'zod'
import type { Agency } from './agencies.ts'
import type { AiTool } from './ai.ts'
import type { Database } from './db.ts'
import {
  areaName,
  BEDROOMS,
  findClosest,
  findListing,
  isSameArea,
  LABELS,
  MIN_PRICE,
  parseCode,
  searchListings,
  type Areas,
  type Listing,
} from './listings.ts'
import { offer } from './schema.ts'

const HOMES_AT_A_TIME = 3

const aiTool = <Input>(description: string, input: z.ZodType<Input>, run: (input: Input) => Promise<unknown>): AiTool => ({
  description,
  input,
  run,
})

/** What the AI can do while answering a Client of this Agency. The Agency is never something the AI chooses. */
export function toolsFor(db: Database, agency: Agency, areas: Areas): Record<string, AiTool> {
  const knownAreas = [...areas.withHomes, ...areas.withoutHomes]
  return {
    search_homes: aiTool(
      'Finds homes that match everything the client wants, cheapest first, or the closest options if none do. Use it only once the client has told you all of it.',
      z.object({
        offer: z.enum(offer.enumValues).describe('sale if they want to buy'),
        areas: z.array(z.string()).min(1).describe('Copied exactly from the lists of areas in your instructions'),
        bedrooms: z.array(z.number().min(BEDROOMS.min).max(BEDROOMS.max)).min(1).describe('2 BHK is 2'),
        budget: z
          .int()
          .positive()
          .nullable()
          .describe(
            'The most they would pay, in rupees, per month for rent. 25k is 25000, 50 lakh is 5000000 and 1.2 cr is 12000000. Null only if they said that any price is fine',
          ),
        alreadyShown: z.array(z.string()).describe('When they ask for more: the listing codes of the homes already shown. Otherwise empty'),
      }),
      async ({ offer, budget, alreadyShown, ...wanted }) => {
        const unknown = wanted.areas.filter((area) => !knownAreas.some((known) => isSameArea(known, area)))
        if (unknown.length > 0) return { problem: `Not in the list of areas: ${unknown.join('; ')}` }
        if (budget !== null && budget < MIN_PRICE[offer]) {
          return { problem: 'The budget must be the full amount in rupees' }
        }
        const need = { ...wanted, offer, budget }
        const shown = alreadyShown.map(parseCode)
        const matching = await searchListings(db, agency.id, need)
        const found = matching.length > 0 ? matching : await findClosest(db, agency, need)
        const left = found.filter((home) => !shown.includes(home.code))
        const homes = left.slice(0, HOMES_AT_A_TIME)
        const notShownYet = left.length - homes.length
        if (matching.length > 0) return { matching: matching.length, homes: homes.map(describe), notShownYet }
        const closestOptions = homes.map((home) => ({
          ...describe(home),
          'Not an exact match':
            budget !== null && home.price > budget
              ? `${rupees(home.price - budget)} over budget`
              : `In ${areaName(home)}, which is nearby`,
        }))
        return { matching: 0, homes: [], closestOptions, notShownYet }
      },
    ),
    get_home: aiTool(
      'Looks up one home: whether it is still available, and all its details.',
      z.object({ code: z.string().describe('The listing code') }),
      async ({ code }) => {
        const found = await findListing(db, agency.id, parseCode(code))
        if (!found) return { problem: 'There is no home with this listing code' }
        if (found.hidden) return { problem: 'This home is no longer available' }
        return describe(found.listing)
      },
    ),
  }
}

const rupees = (amount: number) => `₹${amount.toLocaleString('en-IN')}`

/** A Listing in words, so that the AI has nothing to work out or guess. */
function describe({ photoLinks, ...home }: Listing) {
  const details = {
    ...home,
    price: home.offer === 'rent' ? `${rupees(home.price)} per month` : rupees(home.price),
    deposit: home.offer === 'sale' ? 'does not apply' : home.deposit === null ? null : rupees(home.deposit),
  }
  return Object.fromEntries(
    Object.entries(details).map(([field, value]) => [LABELS[field as keyof Listing], value ?? 'not known']),
  )
}
