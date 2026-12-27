import { createServer, type AddressInfo } from 'node:net'
import pg from 'pg'
import { afterAll, beforeAll, describe, expect, test, vi } from 'vitest'
import { addAgency } from '../src/agencies.ts'
import { startApp, type App } from '../src/app.ts'
import { loadConfig } from '../src/config.ts'
import { FIXED_REPLY } from '../src/conversations.ts'
import { openDatabase } from '../src/db.ts'
import { fakeTelegram, fakeWhatsApp, type FakeChannel } from './fake-channels.ts'

const ADMIN_URL = 'postgres://bot:bot@127.0.0.1:5433/bot'
const NOW = new Date('2026-09-21T14:14:00Z')

const freePort = () =>
  new Promise<number>((resolve) => {
    const server = createServer().listen(0, '127.0.0.1', () => {
      const { port } = server.address() as AddressInfo
      server.close(() => resolve(port))
    })
  })

const whatsapp = fakeWhatsApp(await freePort())
let nextClient = 919800000001
const newClient = () => String(nextClient++)

describe.each<FakeChannel>([fakeTelegram(), whatsapp])('chat on $name', (channel) => {
  const database = `chat_test_${channel.name}`
  const admin = new pg.Pool({ connectionString: ADMIN_URL })
  const databaseUrl = Object.assign(new URL(ADMIN_URL), { pathname: `/${database}` }).href
  const saved = new pg.Pool({ connectionString: databaseUrl })
  saved.on('error', () => {}) // the outage test closes its connections
  let app: App

  beforeAll(async () => {
    await admin.query(`drop database if exists ${database} with (force)`)
    await admin.query(`create database ${database}`)
    const db = await openDatabase(databaseUrl)
    await addAgency(db, 'Another Agency', channel.name, 'another-address')
    await addAgency(db, 'Sunrise Homes', channel.name, channel.address)
    await db.$client.end()
    const config = loadConfig({ CHANNEL: channel.name, DATABASE_URL: databaseUrl, ...channel.env })
    app = await startApp(config, { fetch: channel.fetch, now: () => NOW })
  })

  afterAll(async () => {
    await app?.stop()
    await saved.end()
    await admin.end()
  })

  const repliesTo = (client: string) => channel.sent.filter((s) => s.to === client).map((s) => s.text)

  const messagesOf = async (client: string) => {
    const { rows } = await saved.query(
      `select a.name as agency, c.phone, m.direction, m.text, m.at
       from messages m join clients c on c.id = m.client_id join agencies a on a.id = c.agency_id
       where c.channel_client_id in ($1, 'IN.' || $1) order by m.id`,
      [client],
    )
    return rows
  }

  /** Every job has run, including retries. */
  const jobsDone = () =>
    vi.waitFor(
      async () => {
        const { rows } = await saved.query(`select state from pgboss.job where name not like '\\_\\_pgboss%' and state <> 'completed'`)
        expect(rows).toEqual([])
      },
      { timeout: 20_000, interval: 50 },
    )

  const stopDatabase = async () => {
    await admin.query(`alter database ${database} allow_connections false`)
    await admin.query('select pg_terminate_backend(pid) from pg_stat_activity where datname = $1', [database])
  }
  const startDatabase = () => admin.query(`alter database ${database} allow_connections true`)

  test('a message is saved against the Agency and Client, and gets the fixed reply', async () => {
    const client = newClient()
    await channel.deliver(channel.textMessage(client, 1, 'Hi, 2 BHK in Baner?'))
    await jobsDone()

    expect(repliesTo(client)).toEqual([FIXED_REPLY])
    const common = { agency: 'Sunrise Homes', phone: channel.phoneOf(client) }
    expect(await messagesOf(client)).toEqual([
      { ...common, direction: 'in', text: 'Hi, 2 BHK in Baner?', at: new Date('2026-09-21T14:13:20Z') },
      { ...common, direction: 'out', text: FIXED_REPLY, at: NOW },
    ])
  })

  test('the same message delivered twice gets one reply', async () => {
    const client = newClient()
    const message = channel.textMessage(client, 1, 'Hello')
    await channel.deliver(message)
    await channel.deliver(message)
    await jobsDone()

    expect(repliesTo(client)).toHaveLength(1)
    expect(await messagesOf(client)).toHaveLength(2)
  })

  test('several messages delivered together are all saved', async () => {
    const [first, second] = [newClient(), newClient()]
    await channel.deliver(
      channel.textMessage(first, 1, 'Hi'),
      channel.textMessage(first, 2, 'Any flats?'),
      channel.textMessage(second, 3, 'Hello'),
    )
    await jobsDone()

    const received = async (client: string) => (await messagesOf(client)).filter((m) => m.direction === 'in').map((m) => m.text)
    expect(await received(first)).toEqual(['Hi', 'Any flats?'])
    expect(await received(second)).toEqual(['Hello'])
  })

  test('a photo is saved without text and gets the reply', async () => {
    const client = newClient()
    await channel.deliver(channel.photoMessage(client, 1))
    await jobsDone()

    expect((await messagesOf(client))[0]).toMatchObject({ direction: 'in', text: null })
    expect(repliesTo(client)).toEqual([FIXED_REPLY])
  })

  test("events that aren't Client messages are ignored", async () => {
    const client = newClient()
    const sentBefore = channel.sent.length
    await channel.deliver(...channel.otherEvents(client))
    await jobsDone()

    expect(await messagesOf(client)).toEqual([])
    expect(channel.sent).toHaveLength(sentBefore)
  })

  test('a reply the channel refuses is sent again', async () => {
    const client = newClient()
    channel.failNextSend = 'rejected'
    await channel.deliver(channel.textMessage(client, 1, 'Hello'))
    await jobsDone()

    expect(repliesTo(client)).toEqual([FIXED_REPLY])
    expect(await messagesOf(client)).toHaveLength(2)
  })

  test('a reply refused while the database is unavailable is sent again', async () => {
    const client = newClient()
    channel.failNextSend = 'rejected'
    channel.beforeSend = async () => {
      channel.beforeSend = undefined
      await stopDatabase()
      setTimeout(startDatabase, 1000)
    }
    await channel.deliver(channel.textMessage(client, 1, 'Hello'))
    await vi.waitFor(() => expect(repliesTo(client)).toEqual([FIXED_REPLY]), { timeout: 20_000 })
    await jobsDone()

    expect(await messagesOf(client)).toHaveLength(2)
  })

  test('a message is not saved if its job cannot be', async () => {
    const client = newClient()
    await saved.query('alter table pgboss.job_common rename to job_hidden')
    const delivery = channel.deliver(channel.textMessage(client, 1, 'Hello'))
    await new Promise((resolve) => setTimeout(resolve, 500))
    const savedWithoutJob = await messagesOf(client)
    await saved.query('alter table pgboss.job_hidden rename to job_common')
    await delivery
    expect(savedWithoutJob).toEqual([])

    await jobsDone()
    expect(repliesTo(client)).toEqual([FIXED_REPLY])
  })

  test.each(['lost', 'gateway'] as const)('a retried job does not repeat a reply that was already sent (%s)', async (failure) => {
    const client = newClient()
    channel.failNextSend = failure
    await channel.deliver(channel.textMessage(client, 1, 'Hello'))
    await jobsDone()

    expect(repliesTo(client)).toEqual([FIXED_REPLY])
    expect(await messagesOf(client)).toHaveLength(2)
  })

  test('a message is not confirmed while the database is unavailable, and is answered once it is back', async () => {
    const client = newClient()
    await stopDatabase()

    let confirmed = false
    const delivery = channel.deliver(channel.textMessage(client, 1, 'Hello')).then(() => (confirmed = true))
    await new Promise((resolve) => setTimeout(resolve, 1000))
    expect(confirmed).toBe(false)

    await startDatabase()
    await delivery
    await jobsDone()
    expect(repliesTo(client)).toEqual([FIXED_REPLY])
  })

  if (channel.name === 'whatsapp') {
    const verify = (token: string) =>
      fetch(`${whatsapp.url}?hub.mode=subscribe&hub.challenge=1158201444&hub.verify_token=${token}`)

    test("Meta's verification succeeds with the right token and fails with a wrong one", async () => {
      const right = await verify('test-verify-token')
      expect([right.status, await right.text()]).toEqual([200, '1158201444'])
      const wrong = await verify('wrong')
      expect([wrong.status, await wrong.text()]).toEqual([403, 'Forbidden'])
    })

    test('a request with an invalid signature is rejected and nothing is saved', async () => {
      const client = newClient()
      const body = whatsapp.body({ messages: [whatsapp.textMessage(client, 1, 'Hello')] })
      expect((await whatsapp.post(body, `sha256=${'0'.repeat(64)}`)).status).toBe(401)
      expect((await whatsapp.post(body, '')).status).toBe(401)
      expect(await messagesOf(client)).toEqual([])
    })

    test('a request returns an error while the database is unavailable', async () => {
      await stopDatabase()
      const response = await whatsapp.post(whatsapp.body({ messages: [whatsapp.textMessage(newClient(), 1, 'Hello')] }))
      await startDatabase()
      expect(response.status).toBe(500)
    })

    test('a message to an unknown number is logged and not answered', async () => {
      const client = newClient()
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
      const response = await whatsapp.post(whatsapp.body({ messages: [whatsapp.textMessage(client, 1, 'Hello')] }, '999'))
      await jobsDone()

      expect(response.status).toBe(200)
      expect(warn).toHaveBeenCalledWith(expect.stringContaining('999'))
      expect(repliesTo(client)).toEqual([])
      warn.mockRestore()
    })

    test('a request is confirmed without waiting for the reply', async () => {
      const client = newClient()
      let release!: () => void
      const held = new Promise<void>((resolve) => (release = resolve))
      whatsapp.beforeSend = () => held
      await whatsapp.deliver(whatsapp.textMessage(client, 1, 'Hello'))
      expect(repliesTo(client)).toEqual([])

      release()
      whatsapp.beforeSend = undefined
      await jobsDone()
      expect(repliesTo(client)).toEqual([FIXED_REPLY])
    })

    test('a Client who hides their phone number still gets a reply', async () => {
      const { from, ...message } = whatsapp.textMessage(newClient(), 1, 'Hello')
      await whatsapp.deliver(message)
      await jobsDone()

      expect(repliesTo(`IN.${from}`)).toEqual([FIXED_REPLY])
    })
  }
})

describe('settings', () => {
  const DATABASE_URL = 'postgres://localhost/bot'

  test("only the chosen channel's keys are required", () => {
    expect(loadConfig({ DATABASE_URL, CHANNEL: 'telegram', TELEGRAM_BOT_TOKEN: 't' }).channel.name).toBe('telegram')
    expect(loadConfig({ DATABASE_URL, CHANNEL: 'whatsapp', ...whatsapp.env }).channel.name).toBe('whatsapp')
    expect(() => loadConfig({ DATABASE_URL, CHANNEL: 'telegram' })).toThrow('TELEGRAM_BOT_TOKEN')
    expect(() => loadConfig({ DATABASE_URL, CHANNEL: 'whatsapp', ...whatsapp.env, WHATSAPP_APP_SECRET: '' })).toThrow('WHATSAPP_APP_SECRET')
    expect(() => loadConfig({ DATABASE_URL, CHANNEL: 'sms' })).toThrow('CHANNEL')
  })
})
