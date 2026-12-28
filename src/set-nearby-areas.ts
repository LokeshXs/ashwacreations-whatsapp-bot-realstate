import { setNearbyAreas } from './agencies.ts'
import { loadConfig } from './config.ts'
import { openDatabase } from './db.ts'

const [name, ...groups] = process.argv.slice(2)
if (!name || groups.length === 0) {
  console.error('Usage: npm run nearby-areas -- "<Agency name>" "<Area, City; Area, City>" ["<another group>" ...]')
  process.exit(1)
}
const db = await openDatabase(loadConfig(process.env).databaseUrl)
try {
  const withoutHomes = await setNearbyAreas(db, name, groups)
  console.log(`Saved the nearby areas of ${name}`)
  if (withoutHomes.length > 0) console.log(`There are no homes at the moment in ${withoutHomes.join('; ')}. Check the spelling`)
} finally {
  await db.$client.end()
}
