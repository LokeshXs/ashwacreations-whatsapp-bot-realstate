import { createInterface } from 'node:readline/promises'
import { loadConfig } from './config.ts'
import { openDatabase } from './db.ts'
import { importListings } from './listings-file.ts'
import { logError } from './log.ts'

const [name, path] = process.argv.slice(2)
if (!name || !path) {
  console.error('Usage: npm run import-listings -- "<Agency name>" <Excel file>')
  process.exit(1)
}

async function confirm() {
  const terminal = createInterface({ input: process.stdin, output: process.stdout })
  // Without an answer, such as when the input ends, nothing is changed.
  const closed = new Promise<string>((resolve) => terminal.once('close', () => resolve('')))
  const answer = await Promise.race([terminal.question('Apply these changes? Type yes to confirm: '), closed])
  terminal.close()
  return answer.trim().toLowerCase() === 'yes'
}

const db = await openDatabase(loadConfig(process.env).databaseUrl)
try {
  if (!(await importListings(db, name, path, { print: console.log, confirm }))) process.exitCode = 1
} catch (error) {
  logError('The import failed and nothing was changed:', error)
  process.exitCode = 1
} finally {
  await db.$client.end()
}
