import { startApp } from './app.ts'
import { loadConfig } from './config.ts'

const config = loadConfig(process.env)
const app = await startApp(config)
console.log(`The Bot is running on ${config.channel.name}`)

for (const signal of ['SIGINT', 'SIGTERM'] as const) process.once(signal, () => void app.stop())
