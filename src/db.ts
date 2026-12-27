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

export type Transaction = Parameters<Parameters<Database['transaction']>[0]>[0]

/** Use instead of `db.transaction`, which never gives back a connection that dies while the transaction begins. */
export async function transaction<T>(db: Database, run: (tx: Transaction) => Promise<T>): Promise<T> {
  const client = await db.$client.connect()
  let failed = true
  try {
    const result = await drizzle(client).transaction(run)
    failed = false
    return result
  } finally {
    client.release(failed) // true closes the connection instead of reusing it
  }
}
