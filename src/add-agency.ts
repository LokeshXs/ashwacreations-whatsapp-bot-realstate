import { addAgency } from './agencies.ts'
import { loadConfig } from './config.ts'
import { openDatabase } from './db.ts'

const [name, address] = process.argv.slice(2)
if (!name || !address) {
  console.error('Usage: npm run agency -- "<Agency name>" <Telegram bot ID or WhatsApp phone number ID>')
  process.exit(1)
}
const config = loadConfig(process.env)
const db = await openDatabase(config.databaseUrl)
await addAgency(db, name, config.channel.name, address)
await db.$client.end()
console.log(`${name} now receives messages on ${config.channel.name} ${address}`)
