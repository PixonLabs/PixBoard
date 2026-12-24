import { PGlite } from '@electric-sql/pglite'
import { drizzle } from 'drizzle-orm/pglite'
import type { MigrationMeta } from 'drizzle-orm/migrator'
import journal from '../../../drizzle/meta/_journal.json'
import type { Db } from './db'
import * as schema from './schema'

const files = import.meta.glob<string>('../../../drizzle/*.sql', { query: '?raw', import: 'default', eager: true })

/** Postgres inside an installed app. The boards stay on the device, in the app's own storage. */
export async function openDeviceDb(name: string): Promise<Db> {
  const db = drizzle(new PGlite(`idb://${name}`), { schema })
  const migrations: MigrationMeta[] = journal.entries.map((e) => ({
    sql: files[`../../../drizzle/${e.tag}.sql`]!.split('--> statement-breakpoint'),
    bps: e.breakpoints,
    folderMillis: e.when,
    hash: e.tag,
  }))
  // Drizzle's own migrate() reads the folder from disk, and an app has none. This is the step after that.
  const { dialect, session } = db as unknown as { dialect: { migrate(m: MigrationMeta[], session: unknown, config: object): Promise<void> }; session: unknown }
  await dialect.migrate(migrations, session, {})
  return db as unknown as Db
}
