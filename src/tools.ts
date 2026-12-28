import { z } from 'zod'
import type { AiTool } from './ai.ts'
import type { Database } from './db.ts'
import { BEDROOMS, findClosest, findListing, isSameArea, LABELS, MIN_PRICE, parseCode, searchListings, type Listing } from './listings.ts'
import { offer } from './schema.ts'

const HOMES_AT_A_TIME = 3
const MAX_PHOTOS = 5

const aiTool = <Input>(description: string, input: z.ZodType<Input>, run: (input: Input) => Promise<unknown>): AiTool => ({
  description,
  input,
  run,
})

/**
 * What the AI can do while answering a Client of this Agency. The Agency is never something the AI chooses.
 * `attachPhotos` sets the photos to send with the reply. The tools send nothing, as the reply may still be retried.
 */
export function toolsFor(db: Database, agencyId: number, areas: string[], attachPhotos: (links: string[]) => void): Record<string, AiTool> {
  let photosOf: string | undefined

  async function findOffered(code: string): Promise<{ home: Listing; problem?: never } | { home?: never; problem: string }> {
    const found = await findListing(db, agencyId, parseCode(code))
    if (!found) return { problem: 'There is no home with this listing code' }
    if (found.hidden) return { problem: 'This home is no longer available' }
    return { home: found.listing }
  }

  return {
    search_homes: aiTool(
      'Finds homes that match everything the client wants, cheapest first, or the closest options if none do. Use it only once the client has told you all of it.',
      z.object({
        offer: z.enum(offer.enumValues).describe('sale if they want to buy'),
        areas: z.array(z.string()).min(1).describe('Copied exactly from the list of areas in your instructions'),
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
        const unknown = wanted.areas.filter((area) => !areas.some((known) => isSameArea(known, area)))
        if (unknown.length > 0) return { problem: `Not in the list of areas: ${unknown.join('; ')}` }
        if (budget !== null && budget < MIN_PRICE[offer]) {
          return { problem: 'The budget must be the full amount in rupees' }
        }
        const need = { ...wanted, offer, budget }
        const matching = await searchListings(db, agencyId, need)
        if (matching.length > 0) {
          const { next, notShownYet } = nextHomes(matching, alreadyShown)
          return { matching: matching.length, homes: next.map(describe), notShownYet }
        }
        const closest = await findClosest(db, agencyId, need)
        const { next, notShownYet } = nextHomes(closest, alreadyShown)
        const closestOptions = next.map((home) => ({
          ...describe(home),
          'Not an exact match': `${rupees(home.price - budget!)} over budget`,
        }))
        return { matching: 0, homes: [], closest: closest.length, closestOptions, notShownYet }
      },
    ),
    get_home: aiTool(
      'Looks up one home: whether it is still available, and all its details.',
      z.object({ code: z.string().describe('The listing code') }),
      async ({ code }) => {
        const { problem, home } = await findOffered(code)
        return home ? describe(home) : { problem }
      },
    ),
    send_photos: aiTool(
      'Sends the client the photos of one home, right after your reply. Use it when they ask to see a home or show interest in one, not when you list search results.',
      z.object({ code: z.string().describe('The listing code') }),
      async ({ code }) => {
        const { problem, home } = await findOffered(code)
        if (!home) return { problem }
        if (home.photoLinks.length === 0) return { problem: 'The agency has given no photos of this home' }
        if (photosOf !== undefined && photosOf !== home.code) {
          return { problem: `A reply can have photos of one home only, and this one has those of ${photosOf}` }
        }
        photosOf = home.code
        attachPhotos(home.photoLinks.slice(0, MAX_PHOTOS))
        return { ...describe(home), photos: 'sent right after your reply' }
      },
    ),
  }
}

function nextHomes(found: Listing[], alreadyShown: string[]) {
  const shown = alreadyShown.map(parseCode)
  const left = found.filter((home) => !shown.includes(home.code))
  const next = left.slice(0, HOMES_AT_A_TIME)
  return { next, notShownYet: left.length - next.length }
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
