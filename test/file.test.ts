import { execFile, spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate'
import pg from 'pg'
import readExcelFile from 'read-excel-file/node'
import { afterAll, beforeAll, beforeEach, expect, test } from 'vitest'
import writeExcelFile, { type Row } from 'write-excel-file/node'
import { addAgency, findAgencyByName } from '../src/agencies.ts'
import { openDatabase, type Database } from '../src/db.ts'
import { writeChatSample, writeLeadsFile } from '../src/weekly-files.ts'
import { saveInterest, saveName, saveNeed, type SavedNeed } from '../src/leads.ts'
import { importListings } from '../src/listings-file.ts'
import { alerts, clients, messages } from '../src/schema.ts'

const ADMIN_URL = 'postgres://bot:bot@127.0.0.1:5433/bot'
const database = `file_test_${process.pid}`
const databaseUrl = Object.assign(new URL(ADMIN_URL), { pathname: `/${database}` }).href
const TEMPLATE = fileURLToPath(new URL('../docs/listings-template.xlsx', import.meta.url))

const HEADER = [
  'Listing code', 'Sale or rent', 'Home type', 'City', 'Area', 'Bedrooms (BHK)', 'Price or monthly rent', 'Size in sq ft',
  'Floor', 'Furnishing', 'Parking', 'Deposit (rent only)', 'Available from', 'Notes', 'Photo links',
]
const FLAT = ['A-101', 'Sale', 'Flat', 'Pune', 'Baner', 2, 4500000]
const RENTED = ['A-102', 'Rent', 'Flat', 'Pune', 'Aundh', 1, 25000]
const VILLA = ['V-7', 'Sale', 'Villa', 'Pune', 'Wakad', 4, 21000000]

const admin = new pg.Pool({ connectionString: ADMIN_URL })
let db: Database
let folder: string
let agency: string
let agencies = 0
let files = 0

beforeAll(async () => {
  await admin.query(`create database ${database}`)
  db = await openDatabase(databaseUrl)
  folder = await mkdtemp(join(tmpdir(), 'listings-'))
})

beforeEach(async () => {
  agency = `Agency ${++agencies}`
  await addAgency(db, agency, 'telegram', String(agencies))
})

afterAll(async () => {
  await db?.$client.end()
  await admin.query(`drop database ${database} with (force)`)
  await admin.end()
  if (folder) await rm(folder, { recursive: true })
})

/** Imports a file with these rows below the header, and returns what the operator saw. */
async function importRows(rows: Row[], { header = HEADER as Row, answer = true, name = agency, whileAsking = async () => {} } = {}) {
  const path = join(folder, `${files++}.xlsx`)
  await writeExcelFile([header, ...rows]).toFile(path)
  return importFile(path, { answer, name, whileAsking })
}

async function importFile(path: string, { answer = true, name = agency, whileAsking = async () => {} } = {}) {
  let asked = false
  const lines: string[] = []
  const imported = await importListings(db, name, path, {
    print: (line) => lines.push(line),
    confirm: async () => {
      asked = true
      await whileAsking()
      return answer
    },
  })
  return { imported, asked, output: lines.join('\n') }
}

const listingsOf = async (name = agency) => {
  const { rows } = await db.$client.query(
    `select l.* from listings l join agencies a on a.id = l.agency_id where a.name = $1 order by l.code`,
    [name],
  )
  return rows.map(({ id, agency_id, ...listing }) => listing)
}
/** The codes of the Agency's Listings, with the hidden ones in brackets. */
const codesOf = async (name = agency) => (await listingsOf(name)).map((l) => (l.hidden ? `(${l.code})` : l.code))

test('the homes in a confirmed file are added with all their details', async () => {
  const { imported, asked, output } = await importRows([
    FLAT,
    [
      ' a-102 ', 'RENT', 'house', 'Pune', 'Koregaon  Park', '2.5 BHK', '₹ 1,25,000', '1,200', '3 of 10', 'Semi-furnished', 1, 300000,
      { value: new Date('2027-01-05'), type: Date, format: 'dd/mm/yyyy' }, 'Pets allowed.\nNo brokers.',
      'https://photos.example/1.jpg, https://photos.example/w_300,h_200/2.jpg\nhttps://photos.example/3.jpg',
    ],
  ])

  expect({ imported, asked }).toEqual({ imported: true, asked: true })
  expect(output).toContain('Added (2)')
  expect(await listingsOf()).toEqual([
    {
      code: 'A-101', offer: 'sale', home_type: 'flat', city: 'Pune', area: 'Baner', bedrooms: 2, price: '4500000', size_sq_ft: null,
      floor: null, furnishing: null, parking: null, deposit: null, available_from: null, notes: null, photo_links: [], hidden: false,
    },
    {
      code: 'A-102', offer: 'rent', home_type: 'house', city: 'Pune', area: 'Koregaon Park', bedrooms: 2.5, price: '125000', size_sq_ft: 1200,
      floor: '3 of 10', furnishing: 'Semi-furnished', parking: '1', deposit: '300000', available_from: '2027-01-05',
      notes: 'Pets allowed.\nNo brokers.',
      photo_links: ['https://photos.example/1.jpg', 'https://photos.example/w_300,h_200/2.jpg', 'https://photos.example/3.jpg'],
      hidden: false,
    },
  ])
})

test('a new file changes, hides and adds homes, and says so before it is confirmed', async () => {
  await importRows([FLAT, RENTED])
  const { output } = await importRows([[...FLAT.slice(0, 6), 4700000, 1050], VILLA])

  expect(output).toContain('Added (1):\n  V-7: 4 BHK villa for sale in Wakad, Pune, ₹2,10,00,000\n')
  expect(output).toContain('Changed (1):\n  A-101: Price or monthly rent: 45,00,000 -> 47,00,000; Size in sq ft: (blank) -> 1,050\n')
  expect(output).toMatch(/Hidden.* \(1\):\n  A-102: 1 BHK flat for rent in Aundh, Pune, ₹25,000 a month\n/)
  expect(await codesOf()).toEqual(['A-101', '(A-102)', 'V-7'])
  expect((await listingsOf())[0]).toMatchObject({ price: '4700000', size_sq_ft: 1050 })
})

test('a hidden home whose code reappears is shown again, with its new details', async () => {
  await importRows([FLAT, RENTED])
  await importRows([FLAT])
  const { output } = await importRows([FLAT, [...RENTED.slice(0, 6), 27000]])

  expect(output).toContain('Shown again (1):\n  A-102')
  expect(await codesOf()).toEqual(['A-101', 'A-102'])
  expect((await listingsOf())[1]).toMatchObject({ price: '27000' })
})

test('declining changes nothing', async () => {
  await importRows([FLAT, RENTED])
  const before = await listingsOf()
  const { imported, asked } = await importRows([[...FLAT.slice(0, 6), 4700000], VILLA], { answer: false })

  expect({ imported, asked }).toEqual({ imported: false, asked: true })
  expect(await listingsOf()).toEqual(before)
})

test('importing the same file again asks nothing', async () => {
  await importRows([FLAT, RENTED])
  const { imported, asked, output } = await importRows([RENTED, FLAT])
  expect({ imported, asked }).toEqual({ imported: true, asked: false })
  expect(output).toContain('Nothing to change')
})

test('a file with any problem changes nothing, and lists every problem with its row', async () => {
  await importRows([RENTED])
  const before = await listingsOf()
  const { imported, asked, output } = await importRows([
    FLAT,
    ['A-103', 'lease', 'shop', null, 'Baner', 'two', '45 lakh'],
    [null],
    [null, 'Sale', 'Flat', 'Pune', 'Baner', 2, 45],
    [' a-101', 'Sale', 'Flat', 'Pune', 'Baner', 2, 4500000, 'big', { value: new Date('2027-10-03'), type: Date, format: 'd/m/yyyy' }],
    ['A-104', 'Sale', 'Flat', 'Pune', 'Baner', 2, 4500000, null, null, null, null, 50000, null, null, 'photo1.jpg'],
  ])

  expect({ imported, asked }).toEqual({ imported: false, asked: false })
  expect(output.split('\n').slice(1)).toEqual([
    '  Row 3: Sale or rent must be sale or rent, not "lease"',
    '  Row 3: Home type must be flat or house or villa, not "shop"',
    '  Row 3: City is missing',
    '  Row 3: Bedrooms (BHK) must be a number such as 2 or 2.5, not "two"',
    '  Row 3: Price or monthly rent must be the full amount in rupees, such as 4500000, not "45 lakh"',
    '  Row 5: Listing code is missing',
    '  Row 5: Price or monthly rent must be the full amount in rupees, such as 4500000, not "45"',
    '  Row 6: Size in sq ft must be a number from 1 to 1000000, not "big"',
    '  Row 6: Floor must be text, but is a date. In Excel, format the cell as text and type it again',
    '  Row 6: Listing code A-101 is already used in row 2',
    '  Row 7: Photo links must be links that start with https://, not "photo1.jpg"',
    '  Row 7: Deposit (rent only) must be blank for a home for sale',
  ])
  expect(await listingsOf()).toEqual(before)
})

test('a file with missing, repeated or unknown columns is rejected', async () => {
  const { imported, output } = await importRows([FLAT], { header: [...HEADER.slice(0, 14), 'Pictures', 'City'] })
  expect(imported).toBe(false)
  expect(output.split('\n').slice(1)).toEqual([
    '  Row 1: there is more than one column "City"',
    '  Row 1: there is no column "Photo links"',
    '  Row 1: the column "Pictures" is not in the template',
  ])
})

test('the template has the right columns, and importing it blank does not hide every home', async () => {
  await importRows([FLAT])
  const lines: string[] = []
  const confirm = async () => true
  expect(await importListings(db, agency, TEMPLATE, { print: (line) => lines.push(line), confirm })).toBe(false)
  expect(lines.slice(1)).toEqual(['  There are no homes in the file'])
  expect(await codesOf()).toEqual(['A-101'])
})

test("an import leaves other Agencies' Listings alone, even with the same codes", async () => {
  await addAgency(db, 'Neighbour', 'telegram', 'neighbour')
  await importRows([FLAT, RENTED], { name: 'Neighbour' })
  const before = await listingsOf('Neighbour')
  await importRows([[...FLAT.slice(0, 6), 9900000]])
  await importRows([VILLA])

  expect(await listingsOf('Neighbour')).toEqual(before)
  expect(await codesOf()).toEqual(['(A-101)', 'V-7'])
})

test('a file for an unknown Agency is refused', async () => {
  await expect(importRows([FLAT], { name: 'Nobody' })).rejects.toThrow('There is no Agency named "Nobody"')
})

test('nothing is applied if the Listings changed while the operator was deciding', async () => {
  await importRows([FLAT])
  const second = importRows([VILLA], { whileAsking: async () => void (await importRows([FLAT, RENTED])) })
  await expect(second).rejects.toThrow('Run the import again')
  expect(await codesOf()).toEqual(['A-101', 'A-102'])
})

test('an import that fails halfway changes nothing', async () => {
  await importRows([FLAT])
  await db.$client.query(`alter table listings add constraint no_villas check (home_type <> 'villa') not valid`)
  await expect(importRows([RENTED, VILLA])).rejects.toThrow()
  await db.$client.query('alter table listings drop constraint no_villas')
  expect(await codesOf()).toEqual(['A-101'])
})

test('the command applies the file only when the operator types yes', async () => {
  const path = join(folder, 'command.xlsx')
  await writeExcelFile([HEADER, FLAT]).toFile(path)
  const run = async (typed: string) => {
    const command = spawn(process.execPath, [fileURLToPath(new URL('../src/import-listings.ts', import.meta.url)), agency, path], {
      env: { ...process.env, DATABASE_URL: databaseUrl, CHANNEL: 'telegram', TELEGRAM_BOT_TOKEN: 't', AI_API_KEY: 'k' },
    })
    command.stdin.end(typed)
    let output = ''
    command.stdout.on('data', (data) => (output += data))
    const [code] = await once(command, 'close')
    return { code, output }
  }

  for (const answer of ['', 'no\n']) {
    expect(await run(answer)).toEqual({ code: 1, output: expect.stringContaining('Nothing was changed.') })
    expect(await codesOf()).toEqual([])
  }
  expect(await run('yes\n')).toEqual({ code: 0, output: expect.stringContaining('Done.') })
  expect(await codesOf()).toEqual(['A-101'])
})

test('prices that Clients would be told wrongly are rejected', async () => {
  const sale = (price: string | number) => [...FLAT.slice(0, 6), price]
  const rent = (price: string | number) => [...RENTED.slice(0, 6), price]
  for (const row of [sale(4500), sale('45,00'), sale('0x112A88'), rent('25000 30000'), rent('25,000, 30,000'), rent('25,000-30,000')]) {
    const { imported, output } = await importRows([row])
    expect({ row, imported }).toEqual({ row, imported: false })
    expect(output).toContain('Row 2: Price or monthly rent must be the full amount in rupees')
  }
  for (const row of [sale('₹45,00,000'), sale('4,500,000'), sale('Rs. 4500000'), rent('1000')]) {
    expect({ row, ...(await importRows([row], { answer: false })) }).toMatchObject({ row, asked: true })
  }
})

test('placeholders count as blank', async () => {
  const { imported } = await importRows([[...FLAT, null, 'NA', '-', '?', 0, 'TBD', 'n/a', '--']])
  expect(imported).toBe(true)
  expect((await listingsOf())[0]).toMatchObject({ floor: null, furnishing: null, parking: null, available_from: null, notes: null, photo_links: [] })

  const { output } = await importRows([[...FLAT.slice(0, 4), '-', 2, 4500000]])
  expect(output).toContain('Row 2: Area is missing')
})

test('an available date that could be misread is rejected', async () => {
  const row = (date: string | number) => [[...FLAT, null, null, null, null, null, date]]
  for (const date of ['05/01/2027', 46392]) {
    expect((await importRows(row(date))).output).toContain('Row 2: Available from must be a date such as 5 Jan 2027')
  }
  await importRows(row('Immediately'))
  expect((await listingsOf())[0]).toMatchObject({ available_from: 'Immediately' })
})

test('photo links can be separated by semicolons, and invisible characters in a code are ignored', async () => {
  await importRows([['A-101\u200b', ...FLAT.slice(1), ...Array(7).fill(null), 'https://photos.example/1.jpg;https://photos.example/2.jpg']])
  expect(await listingsOf()).toMatchObject([
    { code: 'A-101', photo_links: ['https://photos.example/1.jpg', 'https://photos.example/2.jpg'] },
  ])
})

test('a cell with a formula error is a problem, not a blank', async () => {
  const path = join(folder, 'formula-error.xlsx')
  await writeExcelFile([HEADER, FLAT, [...RENTED, 12345]]).toFile(path)
  const files = unzipSync(await readFile(path))
  const sheet = Object.keys(files).find((name) => name.endsWith('sheet1.xml'))!
  const xml = strFromU8(files[sheet]!).replace(/<c r="H3"[^>]*><v>12345<\/v>/, '<c r="H3" t="e"><f>B9/0</f><v>#DIV/0!</v>')
  await writeFile(path, zipSync({ ...files, [sheet]: strToU8(xml) }))

  const { imported, output } = await importFile(path)
  expect(imported).toBe(false)
  expect(output.split('\n').slice(1)).toEqual(['  Row 3: cell H3 shows #DIV/0! instead of a value'])
})

test('the sheet with the homes is found by its columns, and two of them are refused', async () => {
  const path = join(folder, 'sheets.xlsx')
  const homes = { sheet: 'Homes', data: [HEADER, FLAT] }
  await writeExcelFile([{ sheet: 'Notes', data: [['Call Asha']] }, homes]).toFile(path)
  expect((await importFile(path)).imported).toBe(true)

  await writeExcelFile([{ sheet: 'Old', data: [HEADER, RENTED] }, homes]).toFile(path)
  const { imported, output } = await importFile(path)
  expect(imported).toBe(false)
  expect(output).toContain('More than one sheet has homes (Old, Homes)')
})

const NOW = new Date('2027-01-12T06:30:00Z')
const NEED: SavedNeed = { offer: 'rent', areas: ['Baner, Pune'], bedrooms: [2, 3], budget: 30000 }

type Message = { at: string; text: string | null; direction?: 'in' | 'out'; unconfirmed?: boolean }

/** Saves a Client of the Agency with these messages, and returns the Client's ID. */
async function addClient(chat: Message[], { name = agency, phone = null as string | null } = {}) {
  const { id: agencyId } = await findAgencyByName(db, name)
  const [client] = await db
    .insert(clients)
    .values({ agencyId, channel: 'whatsapp', channelClientId: `client-${++clientCount}`, phone })
    .returning()
  await db.insert(messages).values(
    chat.map(({ at, text, direction = 'in', unconfirmed }) => ({
      clientId: client!.id, direction, text, at: new Date(at), channelMessageId: unconfirmed ? null : `m${++messageCount}`,
    })),
  )
  return client!.id
}
let clientCount = 0
let messageCount = 0

const listingId = async (code: string, name = agency) => {
  const { id: agencyId } = await findAgencyByName(db, name)
  const { rows } = await db.$client.query('select id from listings where agency_id = $1 and code = $2', [agencyId, code])
  return rows[0].id as number
}

async function readRows(path: string) {
  const [sheet] = await readExcelFile(await readFile(path))
  return sheet!.data
}

const LEADS_HEADER = ['Name', 'Phone number', 'Looking for', 'Listings asked about', 'Last message', 'Agent alerted']

async function leadsOf(name = agency) {
  const path = join(folder, `${files++}.xlsx`)
  const count = await writeLeadsFile(db, name, path)
  const rows = await readRows(path)
  expect(rows[0]).toEqual(LEADS_HEADER)
  expect(rows).toHaveLength(count + 1)
  return rows.slice(1)
}

test("the Leads file has the Agency's Leads and nobody else, the latest first", async () => {
  await addAgency(db, 'Next door', 'telegram', 'next-door')
  await importRows([FLAT, RENTED])
  await importRows([RENTED], { name: 'Next door' })
  // 10 January in India, though still the 9th in UTC.
  const asha = await addClient(
    [
      { at: '2027-01-09T20:00:00Z', text: 'Is A-102 free?' },
      { at: '2027-01-11T06:00:00Z', text: 'Yes, it is', direction: 'out' },
    ],
    { phone: '919800000001' },
  )
  await saveName(db, asha, 'Asha')
  await saveNeed(db, asha, NEED, NOW)
  await saveInterest(db, asha, await listingId('A-102'), NOW)
  await saveInterest(db, asha, await listingId('A-101'), NOW)
  await db.insert(alerts).values([
    { clientId: asha, reason: 'visit', requestedAt: NOW, dueAt: NOW, sentAt: NOW },
    { clientId: asha, reason: 'loan', requestedAt: NOW, dueAt: NOW },
  ])
  const waiting = await addClient([{ at: '2027-01-11T06:00:00Z', text: 'Can I visit A-101?' }])
  await saveInterest(db, waiting, await listingId('A-101'), NOW)
  await db.insert(alerts).values({ clientId: waiting, reason: 'visit', requestedAt: NOW, dueAt: NOW })
  const browsing = await addClient([{ at: '2026-10-01T06:00:00Z', text: 'Any homes to buy?' }])
  await saveNeed(db, browsing, { offer: 'sale', areas: [], bedrooms: [], budget: null }, NOW)
  await addClient([{ at: '2027-01-11T06:00:00Z', text: 'hi' }])
  const neighbours = await addClient([{ at: '2027-01-11T06:00:00Z', text: 'A-102?' }], { name: 'Next door', phone: '919800000009' })
  await saveInterest(db, neighbours, await listingId('A-102', 'Next door'), NOW)

  expect(await leadsOf()).toEqual([
    [null, null, null, 'A-101', new Date('2027-01-11'), 'On its way'],
    ['Asha', '+919800000001', 'to rent, 2 or 3 BHK, in Baner, Pune, up to ₹30,000 per month', 'A-101, A-102', new Date('2027-01-10'), 'Yes'],
    [null, null, 'to buy', null, new Date('2026-10-01'), 'No'],
  ])
  expect(await leadsOf('Next door')).toEqual([[null, '+919800000009', null, 'A-102', new Date('2027-01-11'), 'No']])
})

const CHATS_HEADER = ['Chat', 'Time', 'From', 'Message']

async function chatSampleOf(name = agency) {
  const path = join(folder, `${files++}.xlsx`)
  const count = await writeChatSample(db, name, path, NOW)
  const rows = await readRows(path)
  expect(rows[0]).toEqual(CHATS_HEADER)
  expect(new Set(rows.slice(1).map(([chat]) => chat)).size).toBe(count)
  return { count, rows: rows.slice(1) }
}

test("the chat sample has all of the Agency's chats from the past week if there are few", async () => {
  await addAgency(db, 'Across the road', 'telegram', 'across-the-road')
  await addClient([{ at: '2027-01-11T06:00:00Z', text: 'a neighbour' }], { name: 'Across the road' })
  await addClient([{ at: '2027-01-05T06:00:00Z', text: 'too long ago' }])
  await addClient([
    { at: '2027-01-01T06:00:00Z', text: 'from an earlier week' },
    { at: '2027-01-05T07:00:00Z', text: 'Any 2 BHK in Baner?' },
    { at: '2027-01-05T07:00:05Z', text: 'Yes, A-101.\nWant photos?', direction: 'out' },
    { at: '2027-01-05T07:01:00Z', text: null },
  ])
  await addClient([
    { at: '2027-01-11T20:00:00Z', text: 'hi' },
    { at: '2027-01-11T20:00:05Z', text: 'Hello!', direction: 'out', unconfirmed: true },
  ])

  const { rows } = await chatSampleOf()
  expect(rows).toEqual([
    // Without what was said earlier, the Bot's replies could look invented.
    [1, new Date('2027-01-01T11:30:00Z'), 'Client', 'from an earlier week'],
    [1, new Date('2027-01-05T12:30:00Z'), 'Client', 'Any 2 BHK in Baner?'],
    [1, new Date('2027-01-05T12:30:05Z'), 'Bot', 'Yes, A-101.\nWant photos?'],
    [1, new Date('2027-01-05T12:31:00Z'), 'Client', '(not text, such as a photo or voice note)'],
    [2, new Date('2027-01-12T01:30:00Z'), 'Client', 'hi'],
    [2, new Date('2027-01-12T01:30:05Z'), 'Bot (may not have arrived)', 'Hello!'],
  ])
})

test('the chat sample has 50 random chats if there are more', async () => {
  for (let i = 0; i < 60; i++) await addClient([{ at: '2027-01-11T06:00:00Z', text: `chat ${i}` }])
  const [first, second] = [await chatSampleOf(), await chatSampleOf()]
  expect([first.count, second.count]).toEqual([50, 50])
  expect(first.rows.map(([, , , message]) => message)).not.toEqual(second.rows.map(([, , , message]) => message))
})

test('text from a Client is never a formula', async () => {
  const formula = '=HYPERLINK("https://evil.example","Open")'
  const client = await addClient([{ at: '2027-01-11T06:00:00Z', text: formula }])
  await saveName(db, client, formula)
  await saveNeed(db, client, NEED, NOW)
  const [leads, chats] = [join(folder, 'leads.xlsx'), join(folder, 'chats.xlsx')]
  await writeLeadsFile(db, agency, leads)
  await writeChatSample(db, agency, chats, NOW)

  expect((await readRows(leads))[1]![0]).toBe(formula)
  expect((await readRows(chats))[1]![3]).toBe(formula)
  for (const [path, cell] of [[leads, 'A2'], [chats, 'D2']] as const) {
    const files = unzipSync(await readFile(path))
    const xml = (end: string) => strFromU8(files[Object.keys(files).find((name) => name.endsWith(end))!]!)
    expect(xml('sheet1.xml')).not.toContain('<f')
    // Text format, number 49 in Excel, keeps it text when someone edits the cell.
    const style = new RegExp(`r="${cell}" s="(\\d+)"`).exec(xml('sheet1.xml'))![1]
    expect([...xml('styles.xml').matchAll(/<xf [^>]*>/g)][Number(style)]![0]).toContain('numFmtId="49"')
  }
})

test('the commands save each file in a folder that git ignores, without replacing an earlier one', async () => {
  const run = promisify(execFile)
  const root = fileURLToPath(new URL('..', import.meta.url))
  const command = (what: string, name: string) =>
    run(process.execPath, [join(root, 'src/export.ts'), what, name], {
      cwd: folder,
      env: { ...process.env, DATABASE_URL: databaseUrl, CHANNEL: 'telegram', TELEGRAM_BOT_TOKEN: 't', AI_API_KEY: 'k' },
    })
  const name = `../Sharma/Sons: ${process.pid}`
  await addAgency(db, name, 'telegram', 'sharma')
  await saveNeed(db, await addClient([{ at: new Date().toISOString(), text: 'hello' }], { name }), NEED, NOW)

  const saved: string[] = []
  try {
    for (const [what, output] of [['leads', 'Leads: 1'], ['chats', 'Chats: 1'], ['chats', 'Chats: 1']] as const) {
      const { stdout } = await command(what, name)
      expect(stdout).toContain(output)
      saved.push(/Saved in (.*)/.exec(stdout)![1]!)
    }
    expect(new Set(saved).size).toBe(3)
    expect(await readRows(saved[0]!)).toHaveLength(2)
    for (const path of saved) await run('git', ['check-ignore', path], { cwd: root })
  } finally {
    for (const path of saved) await rm(path)
  }
  await expect(command('leads', 'Nobody')).rejects.toThrow('There is no Agency named "Nobody"')
  await expect(command('homes', name)).rejects.toThrow('Usage')
})
