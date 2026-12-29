import { PgBoss } from 'pg-boss'
import { startAlerts } from './alerts.ts'
import { createAi } from './ai.ts'
import type { Channel } from './channel.ts'
import type { Config } from './config.ts'
import { startConversations } from './conversations.ts'
import { openDatabase } from './db.ts'
import { logError } from './log.ts'
import { telegram } from './telegram.ts'
import { whatsapp } from './whatsapp.ts'

export type App = { stop(): Promise<void> }

/** `fetch`, `now` and `ai` are replaced in the chat test. */
export async function startApp(
  config: Config,
  { fetch = globalThis.fetch, now = () => new Date(), ai = createAi(config.ai) } = {},
): Promise<App> {
  const channel: Channel =
    config.channel.name === 'telegram' ? telegram(config.channel, fetch) : whatsapp(config.channel, fetch)

  const db = await openDatabase(config.databaseUrl)
  // Looks for jobs cut off by a crash more often than the default minute, as they hold up their Client's next reply.
  const boss = new PgBoss({ connectionString: config.databaseUrl, superviseIntervalSeconds: 10, monitorIntervalSeconds: 10 })
  boss.on('error', (error) => logError('Background jobs:', error))
  await boss.start()
  await channel.start(await startConversations(db, boss, channel, ai, config.replyTimes, now))
  const stopAlerts = startAlerts(db, channel, now)

  return {
    async stop() {
      await channel.stop()
      await stopAlerts()
      await boss.stop()
      await db.$client.end()
    },
  }
}
