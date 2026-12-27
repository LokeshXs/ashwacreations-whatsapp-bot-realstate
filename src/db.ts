import { fileURLToPath } from 'node:url'
import { drizzle } from 'drizzle-orm/node-postgres'
import { migrate } from 'drizzle-orm/node-postgres/migrator'
import pg from 'pg'
import { logError } from './log.ts'

export type Database = Awaited<ReturnType<typeof openDatabase>>

/** Connects and brings the tables up to date. */
export async function openDatabase(url: string) {
  const pool = new pg.Pool({ connectionString: url, connectionTimeoutMillis: 5000 })
  // Without these handlers, losing the database would crash the process.
  pool.on('error', (error) => logError('Database connection lost:', error))
  pool.on('connect', (client) => client.on('error', () => {}))
  const db = drizzle(pool)
  await migrate(db, { migrationsFolder: fileURLToPath(new URL('../drizzle', import.meta.url)) })
  return db
}
