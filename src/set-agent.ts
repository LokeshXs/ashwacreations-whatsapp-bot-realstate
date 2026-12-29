import { parseWorkingHours, setAgent } from './agencies.ts'
import { loadConfig } from './config.ts'
import { openDatabase } from './db.ts'

const [name, agent, days, opensAt, closesAt] = process.argv.slice(2)
if (!name || !agent || !days || !opensAt || !closesAt) {
  console.error('Usage: npm run agent -- "<Agency name>" <Agent\'s Telegram @username or ID, or WhatsApp number in digits> Mon,Tue,Wed,Thu,Fri,Sat 10:00 19:00')
  process.exit(1)
}
const config = loadConfig(process.env)
const hours = parseWorkingHours(days, opensAt, closesAt)
const db = await openDatabase(config.databaseUrl)
try {
  await setAgent(db, name, config.channel.name, agent, hours)
  console.log(`${agent} now gets the alerts of ${name}`)
} finally {
  await db.$client.end()
}
