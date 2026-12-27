import { readFile } from 'node:fs/promises'
import { strFromU8, unzipSync } from 'fflate'
import readExcelFile, { type CellValue } from 'read-excel-file/node'
import { findAgencyByName } from './agencies.ts'
import type { Database } from './db.ts'
import {
  applyChanges, changedFields, checkListing, findChanges, isBlank, LABELS, parseCode, type Changes, type Listing, type ListingInput,
} from './listings.ts'

type Operator = { print(line: string): void; confirm(): Promise<boolean> }

/** Replaces the Agency's Listings with the homes in an Excel file, once the operator confirms. Returns whether the file is now in use. */
export async function importListings(db: Database, agencyName: string, path: string, { print, confirm }: Operator) {
  const agency = await findAgencyByName(db, agencyName)
  const { newList, problems } = await readListings(path)
  if (problems.length > 0) {
    print(`Nothing was imported. Problems in the file (${problems.length}):`)
    for (const problem of problems) print(`  ${problem}`)
    return false
  }

  const changes = await findChanges(db, agency.id, newList)
  if (Object.values(changes).every((list) => list.length === 0)) {
    print(`Nothing to change: ${agency.name} already offers exactly the homes in the file.`)
    return true
  }
  for (const line of describeChanges(changes)) print(line)
  if (!(await confirm())) {
    print('Nothing was changed.')
    return false
  }
  await applyChanges(db, agency.id, newList, changes)
  print(`Done. Homes on offer from ${agency.name}: ${newList.length}`)
  return true
}

async function readListings(path: string): Promise<{ newList: Listing[]; problems: string[] }> {
  const file = await readFile(path)
  const sheets = await readExcelFile(file)
  const errorCells = findErrorCells(file)
  if (errorCells.length > 0) return { newList: [], problems: errorCells }

  const isCode = (title: CellValue | null) => normalizeTitle(title) === normalizeTitle(LABELS.code)
  const withHomes = sheets.filter(({ data }) => data[0]?.some(isCode))
  if (withHomes.length > 1) {
    const names = withHomes.map(({ sheet }) => sheet).join(', ')
    return { newList: [], problems: [`More than one sheet has homes (${names}). Hidden sheets count too. Keep only the right one`] }
  }
  const [header = [], ...rows] = (withHomes[0] ?? sheets[0])?.data ?? []
  const titles = header.map(normalizeTitle)
  const fields = Object.entries(LABELS) as [keyof Listing, string][]
  const known = fields.map(([, label]) => normalizeTitle(label))

  const problems: string[] = []
  // An optional column must be there too, or the import would clear that detail of every home.
  for (const [, label] of fields) {
    const count = titles.filter((title) => title === normalizeTitle(label)).length
    if (count === 0) problems.push(`Row 1: there is no column "${label}"`)
    if (count > 1) problems.push(`Row 1: there is more than one column "${label}"`)
  }
  titles.forEach((title, i) => {
    if (title && !known.includes(title)) problems.push(`Row 1: the column "${header[i]}" is not in the template`)
  })
  if (problems.length > 0) return { newList: [], problems }

  const newList: Listing[] = []
  const rowOfCode = new Map<string, number>()
  rows.forEach((row, i) => {
    if (row.every(isBlank)) return
    const rowNumber = i + 2
    const input: ListingInput = Object.fromEntries(fields.map(([field], f) => [field, row[titles.indexOf(known[f]!)]]))
    const result = checkListing(input)
    if ('listing' in result) newList.push(result.listing)
    else problems.push(...result.problems.map((problem) => `Row ${rowNumber}: ${problem}`))

    if (isBlank(input.code) || input.code instanceof Date) return
    const code = parseCode(input.code!)
    const earlier = rowOfCode.get(code)
    if (earlier) problems.push(`Row ${rowNumber}: ${LABELS.code} ${code} is already used in row ${earlier}`)
    else rowOfCode.set(code, rowNumber)
  })
  // Importing an empty file would hide every home.
  if (newList.length === 0 && problems.length === 0) problems.push('There are no homes in the file')
  return { newList, problems }
}

/** Cells such as #REF!, on any sheet. They are looked up separately because `readExcelFile` returns them as blank. */
function findErrorCells(file: Uint8Array) {
  const sheets = unzipSync(file, { filter: ({ name }) => /^xl\/worksheets\/[^/]+\.xml$/.test(name) })
  return Object.values(sheets).flatMap((xml) =>
    [...strFromU8(xml).matchAll(/<(?:\w+:)?c\s([^>]*\bt="e"[^>]*)>.*?<(?:\w+:)?v>([^<]*)/gs)].map(([, attributes, error]) => {
      const cell = /\br="([A-Z]+(\d+))"/.exec(attributes!)
      return `Row ${cell?.[2]}: cell ${cell?.[1]} shows ${error} instead of a value`
    }),
  )
}

const normalizeTitle = (title: CellValue | null) => String(title ?? '').trim().replace(/\s+/g, ' ').toLowerCase()

function* describeChanges({ added, changed, shownAgain, hidden }: Changes) {
  yield* describeList('Added', added.map(describe))
  yield* describeList(
    'Changed',
    changed.map(({ from, to }) => {
      const details = changedFields(from, to).map((field) => `${LABELS[field]}: ${show(from[field])} -> ${show(to[field])}`)
      return `${to.code}: ${details.join('; ')}`
    }),
  )
  yield* describeList('Shown again', shownAgain.map(describe))
  yield* describeList('Hidden, as they are not in the file', hidden.map(describe))
}

function* describeList(title: string, lines: string[]) {
  if (lines.length === 0) return
  yield `${title} (${lines.length}):`
  for (const line of lines) yield `  ${line}`
}

const describe = (l: Listing) =>
  `${l.code}: ${l.bedrooms} BHK ${l.homeType} for ${l.offer} in ${l.area}, ${l.city}, ₹${show(l.price)}${l.offer === 'rent' ? ' a month' : ''}`

function show(value: Listing[keyof Listing]) {
  if (value === null || (Array.isArray(value) && value.length === 0)) return '(blank)'
  if (Array.isArray(value)) return value.join(' ')
  return typeof value === 'number' ? value.toLocaleString('en-IN') : value
}
