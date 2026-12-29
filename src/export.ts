import { mkdir } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { INDIA_OFFSET_MS } from './alerts.ts'
import { loadConfig } from './config.ts'
import { openDatabase } from './db.ts'
import { writeChatSample, writeLeadsFile } from './weekly-files.ts'

const [what, name] = process.argv.slice(2)
if (!name || (what !== 'leads' && what !== 'chats')) {
  console.error('Usage: npm run leads -- "<Agency name>", or npm run chat-sample -- "<Agency name>"')
  process.exit(1)
}
const now = new Date()
const db = await openDatabase(loadConfig(process.env).databaseUrl)
try {
  // Not the current folder, as only this one is kept out of git.
  const folder = fileURLToPath(new URL('../exports/', import.meta.url))
  await mkdir(folder, { recursive: true })
  // With the time, so that a new file never replaces one that somebody has written notes in.
  const time = new Date(now.getTime() + INDIA_OFFSET_MS).toISOString().slice(0, 19).replace('T', ' ').replaceAll(':', '-')
  const path = `${folder}${name.replace(/[^\p{L}\p{M}\p{N} ]+/gu, '-')} ${what} ${time}.xlsx`
  const count = what === 'leads' ? await writeLeadsFile(db, name, path) : await writeChatSample(db, name, path, now)
  console.log(`${what === 'leads' ? 'Leads' : 'Chats'}: ${count}\nSaved in ${path}`)
} finally {
  await db.$client.end()
}
