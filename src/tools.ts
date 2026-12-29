import { z } from 'zod'
import { requestAlert, type WorkingHours } from './alerts.ts'
import type { AiTool } from './ai.ts'
import type { Database } from './db.ts'
import { saveInterest, saveName, saveNeed, type Client } from './leads.ts'
import {
  BEDROOMS,
  findClosest,
  findListing,
  isSameArea,
  LABELS,
  MIN_PRICE,
  parseCode,
  parseText,
  rupees,
  searchListings,
  type Listing,
} from './listings.ts'
import { alertReason, offer } from './schema.ts'

const HOMES_AT_A_TIME = 3
const MAX_PHOTOS = 5

const aiTool = <Input>(description: string, input: z.ZodType<Input>, run: (input: Input) => Promise<unknown>): AiTool => ({
  description,
  input,
  run,
})

const bedrooms = z.array(z.number().min(BEDROOMS.min).max(BEDROOMS.max))
const budgetIn = 'The most they would pay, in rupees, per month for rent. 25k is 25000, 50 lakh is 5000000 and 1.2 cr is 12000000.'
const isTooLow = (budget: number, offer: Listing['offer']) => budget < MIN_PRICE[offer]
const BUDGET_TOO_LOW = { problem: 'The budget must be the full amount in rupees' }

/** Text from the Client, without what Postgres can't store (NUL and half an emoji). It's cut, as it goes into every AI call. */
const clean = (text: string) => parseText(text.replaceAll('\0', '')).slice(0, 100).toWellFormed()

const ASK_PHONE =
  'We do not have their phone number. A button to share it appears below your reply: ask them to tap it, so that the agent can call. Do not ask them to type it.'

/** What goes along with the AI's reply once it is sent. The tools send nothing, as the reply may still be retried. */
export type Extras = { photoLinks: string[]; asksName: boolean }

/** What the AI can do while answering this Client. The Client and their Agency are never something the AI chooses. */
export function toolsFor({ db, client, areas, now, extras, agent }: {
  db: Database
  client: Client
  areas: string[]
  now: Date
  extras: Extras
  /** Undefined if the Agency has no Agent to alert. */
  agent?: { hours: WorkingHours; needsPhone: boolean }
}): Record<string, AiTool> {
  const { agencyId } = client
  let nameKnown = client.name !== null
  let photosOf: string | undefined

  /** Also saves that the Client asked about it, even if it is no longer available. */
  async function findAskedAbout(code: string): Promise<{ id?: number; home?: Listing; problem?: string }> {
    const found = await findListing(db, agencyId, parseCode(code))
    if (!found) return { problem: 'There is no home with this listing code' }
    await saveInterest(db, client.id, found.id, now)
    if (found.hidden) return { id: found.id, problem: 'This home is no longer available' }
    return { id: found.id, home: found.listing }
  }

  /** Added to a tool's answer at a good moment to ask for the name, if the Client was never asked. */
  function askName() {
    if (nameKnown || client.nameAskedAt) return {}
    extras.asksName = true
    return { askName: 'You do not know their name yet. Say everything else you need to first, including any offer of more homes or of an agent, then end this reply by asking for their name.' }
  }

  return {
    search_homes: aiTool(
      'Finds homes that match everything the client wants, cheapest first, or the closest options if none do. Use it only once the client has told you all of it.',
      z.object({
        offer: z.enum(offer.enumValues).describe('sale if they want to buy'),
        areas: z.array(z.string()).min(1).describe('Copied exactly from the list of areas in your instructions'),
        bedrooms: bedrooms.min(1).describe('2 BHK is 2'),
        budget: z.int().positive().nullable().describe(`${budgetIn} Null only if they said that any price is fine`),
        alreadyShown: z.array(z.string()).describe('When they ask for more: the listing codes of the homes already shown. Otherwise empty'),
      }),
      async ({ offer, budget, alreadyShown, ...wanted }) => {
        const unknown = wanted.areas.filter((area) => !areas.some((known) => isSameArea(known, area)))
        if (unknown.length > 0) return { problem: `Not in the list of areas: ${unknown.join('; ')}` }
        if (budget !== null && isTooLow(budget, offer)) return BUDGET_TOO_LOW
        const need = { ...wanted, offer, budget }
        await saveNeed(db, client.id, { ...need, budget: budget ?? 'any' }, now)
        const matching = await searchListings(db, agencyId, need)
        if (matching.length > 0) {
          const { next, notShownYet } = nextHomes(matching, alreadyShown)
          return { matching: matching.length, homes: next.map(describe), notShownYet, ...askName() }
        }
        const closest = await findClosest(db, agencyId, need)
        const { next, notShownYet } = nextHomes(closest, alreadyShown)
        const closestOptions = next.map((home) => ({
          ...describe(home),
          'Not an exact match': `${rupees(home.price - budget!)} over budget`,
        }))
        return { matching: 0, homes: [], closest: closest.length, closestOptions, notShownYet, ...askName() }
      },
    ),
    get_home: aiTool(
      'Looks up one home: whether it is still available, and all its details.',
      z.object({ code: z.string().describe('The listing code') }),
      async ({ code }) => {
        const { problem, home } = await findAskedAbout(code)
        return home ? { ...describe(home), ...askName() } : { problem }
      },
    ),
    send_photos: aiTool(
      'Sends the client the photos of one home, right after your reply. Use it when they ask to see a home or show interest in one, not when you list search results.',
      z.object({ code: z.string().describe('The listing code') }),
      async ({ code }) => {
        const { problem, home } = await findAskedAbout(code)
        if (!home) return { problem }
        if (home.photoLinks.length === 0) return { ...describe(home), photos: 'none, the agency has not given any', ...askName() }
        if (photosOf !== undefined && photosOf !== home.code) {
          return { problem: `A reply can have photos of one home only, and this one has those of ${photosOf}` }
        }
        photosOf = home.code
        extras.photoLinks = home.photoLinks.slice(0, MAX_PHOTOS)
        return { ...describe(home), photos: 'sent right after your reply', ...askName() }
      },
    ),
    save_need: aiTool(
      'Saves what the client wants, when they have told you some of it but you cannot search yet, or want an area without homes. It replaces what was saved, so give everything they want as of now. search_homes saves it by itself.',
      z.object({
        offer: z.enum(offer.enumValues).nullable().describe('sale if they want to buy. Null if they have not said'),
        areas: z.array(z.string()).describe('As in the list of areas in your instructions, or as they wrote it if it is not there. Empty if they have not said'),
        bedrooms: bedrooms.describe('2 BHK is 2. Empty if they have not said'),
        budget: z
          .union([z.int().positive(), z.literal('any')])
          .nullable()
          .describe(`${budgetIn} "any" if they said that any price is fine. Null if they have not said`),
      }),
      async ({ areas, ...rest }) => {
        const need = { ...rest, areas: areas.map(clean).filter(Boolean) }
        if (!need.offer && need.areas.length === 0 && need.bedrooms.length === 0 && need.budget === null) {
          return { problem: 'They have not said what they want yet' }
        }
        // The lower minimum if we don't know which yet.
        if (typeof need.budget === 'number' && isTooLow(need.budget, need.offer ?? 'rent')) return BUDGET_TOO_LOW
        await saveNeed(db, client.id, need, now)
        const isComplete = need.offer && need.areas.length > 0 && need.bedrooms.length > 0 && need.budget !== null
        return { saved: true, ...(isComplete && askName()) }
      },
    ),
    save_name: aiTool(
      "Saves the client's own name, when they tell you.",
      z.object({ name: z.string() }),
      async ({ name }) => {
        const cleaned = clean(name)
        if (!cleaned) return { problem: 'The name is empty' }
        await saveName(db, client.id, cleaned)
        nameKnown = true
        return { saved: true }
      },
    ),
    ...(agent && {
      request_agent: aiTool(
        "Asks one of the agency's agents, a person, to contact the client.",
        z.object({
          reason: z
            .enum(alertReason.enumValues)
            .describe(
              'person: they ask for a person or a call. visit: they want to see a home in person. price: they want to negotiate. loan: they want loan advice. no_answer: you could not answer or had no suitable home, and they accepted your offer of an agent. complaint: they are upset or complaining',
            ),
          code: z.string().nullable().describe('The listing code, if it is about one home. Otherwise null'),
        }),
        async ({ reason, code }) => {
          // A home that is no longer available is fine, as they may want to talk about it.
          const { id: listingId = null, problem } = code === null ? {} : await findAskedAbout(code)
          if (code !== null && listingId === null) return { problem }
          const missing = { ...(agent.needsPhone && { askPhone: ASK_PHONE }), ...askName() }
          const when = await requestAlert(db, { clientId: client.id, reason, listingId }, agent.hours, {
            now,
            waitForDetails: Object.keys(missing).length > 0,
          })
          return { tellThem: `An agent will contact them ${when}, from the agent's own number`, ...missing }
        },
      ),
    }),
  }
}

function nextHomes(found: Listing[], alreadyShown: string[]) {
  const shown = alreadyShown.map(parseCode)
  const left = found.filter((home) => !shown.includes(home.code))
  const next = left.slice(0, HOMES_AT_A_TIME)
  return { next, notShownYet: left.length - next.length }
}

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
