import { PGlite } from '@electric-sql/pglite'
import { drizzle } from 'drizzle-orm/pglite'
import { migrate } from 'drizzle-orm/pglite/migrator'
import type { Db } from './db'
import * as schema from './schema'

/** Postgres inside this process. Used on a developer's computer and in tests. */
export async function openLocalDb(folder?: string): Promise<{ db: Db; close(): Promise<void> }> {
  const client = new PGlite(folder)
  const db = drizzle(client, { schema })
  await migrate(db, { migrationsFolder: 'drizzle' })
  return { db: db as unknown as Db, close: () => client.close() }
}
