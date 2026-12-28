import { z } from 'zod'
import type { AiTool } from './ai.ts'
import type { Database } from './db.ts'
import { findListing, isSameArea, LABELS, parseCode, searchListings, type Listing } from './listings.ts'
import { offer } from './schema.ts'

const HOMES_AT_A_TIME = 3

const tool = <Input>(description: string, input: z.ZodType<Input>, run: (input: Input) => Promise<unknown>): AiTool => ({
  description,
  input,
  run,
})

/** What the AI can do while answering a Client of this Agency. The Agency is never something the AI chooses. */
export function toolsFor(db: Database, agencyId: number, areas: string[]): Record<string, AiTool> {
  return {
    search_homes: tool(
      'Finds homes that match everything the client wants, cheapest first. Use it only once the client has told you all of it.',
      z.object({
        offer: z.enum(offer.enumValues).describe('sale if they want to buy'),
        areas: z.array(z.string()).min(1).describe('Copied exactly from the list of areas in your instructions'),
        bedrooms: z.array(z.number()).min(1).describe('2 BHK is 2'),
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
        // No home costs less, so it must be in lakhs or thousands.
        if (budget !== null && budget < (offer === 'sale' ? 100_000 : 1000)) {
          return { problem: 'The budget must be the full amount in rupees' }
        }
        const matching = await searchListings(db, agencyId, { ...wanted, offer, budget })
        const shown = alreadyShown.map(parseCode)
        const left = matching.filter((home) => !shown.includes(home.code))
        const homes = left.slice(0, HOMES_AT_A_TIME)
        return { matching: matching.length, homes: homes.map(describe), notShownYet: left.length - homes.length }
      },
    ),
    get_home: tool(
      'Looks up one home: whether it is still available, and all its details.',
      z.object({ code: z.string().describe('The listing code') }),
      async ({ code }) => {
        const found = await findListing(db, agencyId, parseCode(code))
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
