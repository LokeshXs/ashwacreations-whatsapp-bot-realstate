import { integer, pgEnum, pgTable, primaryKey, text, timestamp, unique } from 'drizzle-orm/pg-core'

export const channel = pgEnum('channel', ['telegram', 'whatsapp'])
export const direction = pgEnum('direction', ['in', 'out'])

export const agencies = pgTable('agencies', {
  id: integer().primaryKey().generatedAlwaysAsIdentity(),
  name: text().notNull().unique(),
  officePhone: text('office_phone'),
  /** What the Bot may tell Clients about the Agency, such as its address and opening hours. */
  facts: text(),
})

/** The Telegram bot or WhatsApp number an Agency receives messages on. */
export const agencyChannels = pgTable(
  'agency_channels',
  {
    channel: channel().notNull(),
    address: text().notNull(),
    agencyId: integer('agency_id').notNull().references(() => agencies.id),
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
