import { bigint, boolean, integer, jsonb, pgEnum, pgTable, primaryKey, real, text, timestamp, unique } from 'drizzle-orm/pg-core'
import type { WorkingHours } from './alerts.ts'
import type { SavedNeed } from './leads.ts'

export const channel = pgEnum('channel', ['telegram', 'whatsapp'])
export const direction = pgEnum('direction', ['in', 'out'])
export const offer = pgEnum('offer', ['sale', 'rent'])
export const alertReason = pgEnum('alert_reason', ['person', 'visit', 'price', 'loan', 'no_answer', 'complaint'])
export const homeType = pgEnum('home_type', ['flat', 'house', 'villa'])

export const agencies = pgTable('agencies', {
  id: integer().primaryKey().generatedAlwaysAsIdentity(),
  name: text().notNull().unique(),
  officePhone: text('office_phone'),
  /** What the Bot may tell Clients about the Agency, such as its address and opening hours. */
  facts: text(),
  /** When the Agent gets alerts, in India time. Null until an Agent is set. */
  workingHours: jsonb('working_hours').$type<WorkingHours>(),
})

/** The Telegram bot or WhatsApp number an Agency receives messages on. */
export const agencyChannels = pgTable(
  'agency_channels',
  {
    channel: channel().notNull(),
    address: text().notNull(),
    agencyId: integer('agency_id').notNull().references(() => agencies.id),
    /** The Telegram ID or WhatsApp number of the Agent who gets the alerts. */
    agentId: text('agent_id'),
  },
  (t) => [primaryKey({ columns: [t.channel, t.address] }), unique().on(t.agencyId, t.channel)],
)

export const clients = pgTable(
  'clients',
  {
    id: integer().primaryKey().generatedAlwaysAsIdentity(),
    agencyId: integer('agency_id').notNull().references(() => agencies.id),
    channel: channel().notNull(),
    channelClientId: text('channel_client_id').notNull(),
    phone: text(),
    /** On Telegram, if they have one. */
    username: text(),
    /** As the Client gave it, cut if very long. */
    name: text(),
    /** When the Bot asked for the name, which it does only once. */
    nameAskedAt: timestamp('name_asked_at', { withTimezone: true }),
    /** What the Client wants now. Replaced when they change their mind. */
    need: jsonb().$type<SavedNeed>(),
    /** When they became a Lead. Null if they aren't one. */
    leadSince: timestamp('lead_since', { withTimezone: true }),
  },
  (t) => [unique().on(t.agencyId, t.channel, t.channelClientId)],
)

export const messages = pgTable(
  'messages',
  {
    id: integer().primaryKey().generatedAlwaysAsIdentity(),
    clientId: integer('client_id').notNull().references(() => clients.id),
    direction: direction().notNull(),
    /** Null on a reply until the channel confirms it was sent. */
    channelMessageId: text('channel_message_id'),
    /** Null when the Client sent something other than text. */
    text: text(),
    at: timestamp({ withTimezone: true }).notNull(),
    /** When we saved it, by the database's clock. `at` is the channel's clock, and only to the second. */
    receivedAt: timestamp('received_at', { withTimezone: true }).notNull().defaultNow(),
    /** Incoming only. Set just before the reply is sent. */
    answeredAt: timestamp('answered_at', { withTimezone: true }),
  },
  (t) => [unique().on(t.clientId, t.channelMessageId)],
)

export const listings = pgTable(
  'listings',
  {
    id: integer().primaryKey().generatedAlwaysAsIdentity(),
    agencyId: integer('agency_id').notNull().references(() => agencies.id),
    /** The Agency's own code for the home, in capitals. Agencies are told not to reuse it for another home. */
    code: text().notNull(),
    offer: offer().notNull(),
    homeType: homeType('home_type').notNull(),
    city: text().notNull(),
    area: text().notNull(),
    /** Can be a half, as in 2.5 BHK. */
    bedrooms: real().notNull(),
    /** In rupees: the price, or the rent per month. */
    price: bigint({ mode: 'number' }).notNull(),
    // Null in the details below means that the Agency hasn't told us.
    sizeSqFt: integer('size_sq_ft'),
    floor: text(),
    furnishing: text(),
    parking: text(),
    deposit: bigint({ mode: 'number' }),
    availableFrom: text('available_from'),
    notes: text(),
    photoLinks: text('photo_links').array().notNull(),
    /** Not in the Agency's latest file, so never offered to Clients. */
    hidden: boolean().notNull().default(false),
  },
  (t) => [unique().on(t.agencyId, t.code)],
)

/** The Listings a Client asked about. */
export const clientListings = pgTable(
  'client_listings',
  {
    clientId: integer('client_id').notNull().references(() => clients.id),
    listingId: integer('listing_id').notNull().references(() => listings.id),
  },
  (t) => [primaryKey({ columns: [t.clientId, t.listingId] })],
)

/** A Client's request for a person, sent to the Agency's Agent. */
export const alerts = pgTable('alerts', {
  id: integer().primaryKey().generatedAlwaysAsIdentity(),
  clientId: integer('client_id').notNull().references(() => clients.id),
  reason: alertReason().notNull(),
  listingId: integer('listing_id').references(() => listings.id),
  requestedAt: timestamp('requested_at', { withTimezone: true }).notNull(),
  dueAt: timestamp('due_at', { withTimezone: true }).notNull(),
  sentAt: timestamp('sent_at', { withTimezone: true }),
})
