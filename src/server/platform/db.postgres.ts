import { drizzle } from 'drizzle-orm/postgres-js'
import postgres from 'postgres'
import type { Db } from './db'
import * as schema from './schema'

/** A real Postgres server, such as Neon. */
export function openPostgres(url: string): { db: Db; close(): Promise<void> } {
  const client = postgres(url, { max: 5, fetch_types: false })
  return { db: drizzle(client, { schema }) as unknown as Db, close: () => client.end() }
}
