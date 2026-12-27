import { setAgencyFacts } from './agencies.ts'
import { loadConfig } from './config.ts'
import { openDatabase } from './db.ts'

const [name, officePhone, facts] = process.argv.slice(2)
if (!name || !officePhone || !facts) {
  console.error('Usage: npm run agency-facts -- "<Agency name>" "<office contact number>" "<address, opening hours and so on>"')
  process.exit(1)
}
const db = await openDatabase(loadConfig(process.env).databaseUrl)
try {
  await setAgencyFacts(db, name, officePhone, facts)
  console.log(`Saved the facts of ${name}`)
} finally {
  await db.$client.end()
}
