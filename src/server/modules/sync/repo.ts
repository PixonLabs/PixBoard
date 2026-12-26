import { getTableColumns, getTableName, sql } from 'drizzle-orm'
import { rows, type Db } from '../../platform/db'
import { boards, columns, groups, items, miniApps } from '../../platform/schema'

/** In this order, so a row's board and group are there before it. */
const TABLES = [boards, columns, groups, items, miniApps]

export const syncRepo = (db: Db) => ({
  /**
   * Everything in a workspace as JSON text, removed rows too. The same rows always give the same text.
   * Times never pass through JavaScript, which would drop their microseconds.
   */
  async snapshot(workspaceId: string): Promise<string> {
    return db.transaction(async (tx) => {
      await tx.execute(sql`set local time zone 'UTC'`)
      const own = sql`board_id in (select id from boards where workspace_id = ${workspaceId})`
      const all = (table: string, row: string, where: unknown) =>
        sql`coalesce((select jsonb_agg(${sql.raw(row)} order by t.id collate "C") from ${sql.identifier(table)} t where ${where}), '[]'::jsonb)`
      const [found] = await rows<{ json: string }>(
        tx,
        sql`select jsonb_build_object('format', 2,
              'boards', ${all('boards', "to_jsonb(t) - 'workspace_id'", sql`workspace_id = ${workspaceId}`)},
              'columns', ${all('columns', 'to_jsonb(t)', own)},
              'groups', ${all('groups', 'to_jsonb(t)', own)},
              'items', ${all('items', 'to_jsonb(t)', own)},
              'mini_apps', ${all('mini_apps', 'to_jsonb(t)', own)}
            )::text as json`,
      )
      return found!.json
    })
  },

  /** Takes in another device's snapshot: the newer row wins. True when anything here changed. */
  async merge(workspaceId: string, snapshot: string): Promise<boolean> {
    return db.transaction(async (tx) => {
      await tx.execute(sql`set local time zone 'UTC'`)
      let changed = false
      for (const table of TABLES) {
        const name = getTableName(table)
        const into = sql.identifier(name)
        // A file from before mini apps has none.
        let list = sql`coalesce(${snapshot}::text::jsonb -> ${name}::text, '[]'::jsonb)`
        // Boards travel without a workspace. Here they belong to this device's one.
        if (table === boards)
          list = sql`(select coalesce(jsonb_agg(e || jsonb_build_object('workspace_id', ${workspaceId}::text)), '[]'::jsonb) from jsonb_array_elements(${list}) e)`
        const set = sql.join(
          Object.values(getTableColumns(table))
            .map((c) => c.name)
            .filter((c) => c !== 'id' && c !== 'workspace_id')
            .map((c) => sql`${sql.identifier(c)} = excluded.${sql.identifier(c)}`),
          sql`, `,
        )
        // Two devices can give different changes the same time. The content then decides, the same way everywhere.
        const written = await rows(
          tx,
          sql`insert into ${into} select * from jsonb_populate_recordset(null::${into}, ${list})
              on conflict (id) do update set ${set}
              where (excluded.updated_at, to_jsonb(excluded)::text collate "C") > (${into}.updated_at, to_jsonb(${into}.*)::text collate "C")
              returning id`,
        )
        if (written.length) changed = true
      }
      return changed
    })
  },
})
