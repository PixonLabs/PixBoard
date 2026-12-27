import { and, count, eq, isNull, sql } from 'drizzle-orm'
import type { BoardSummary, Column } from '../../../shared/types'
import { rows, type Db } from '../../platform/db'
import { boards, columns, groups, items, miniApps } from '../../platform/schema'

export interface NewBoard {
  board: { id: string; workspaceId: string; name: string; view: string }
  columns: Column[]
  groups: { id: string; name: string; position: string }[]
  items?: { id: string; groupId: string; name: string; notes: string; position: string; values: Record<string, unknown> }[]
  apps?: { id: string; name: string; definition: unknown }[]
}

export const boardsRepo = (db: Db) => ({
  async workspaceOf(boardId: string): Promise<string | undefined> {
    const [row] = await db.select({ id: boards.workspaceId }).from(boards).where(eq(boards.id, boardId))
    return row?.id
  },

  /** Every board a person can open, with one value per item from the column that tracks progress. */
  list(userId: string, progressTypes: string[]): Promise<BoardSummary[]> {
    const types = sql.join(progressTypes.map((t) => sql`${t}`), sql`, `)
    return rows<BoardSummary>(
      db,
      sql`select b.id, b.name, s.type as "stateType", s.settings as "stateSettings",
            coalesce((
              select json_agg(json_build_object('id', a.id, 'name', a.name) order by a.created_at, a.id)
              from mini_apps a where a.board_id = b.id and a.removed_at is null
            ), '[]'::json) as apps,
            coalesce((
              select json_agg(i.values -> s.id order by g.position collate "C", i.position collate "C", i.id)
              from items i join groups g on g.id = i.group_id
              where i.board_id = b.id and i.removed_at is null
            ), '[]'::json) as states
          from boards b
          join members m on m.workspace_id = b.workspace_id and m.user_id = ${userId}
          left join lateral (
            select c.id, c.type, c.settings from columns c
            where c.board_id = b.id and c.removed_at is null and c.type in (${types})
              -- A tag column counts only when it is a stage: some option says how far along it is.
              and (c.type <> 'tag' or jsonb_path_exists(c.settings, '$.options[*].progress'))
            order by array_position(array[${types}]::text[], c.type), c.position collate "C" limit 1
          ) s on true
          where b.removed_at is null
          order by b.created_at, b.id`,
    )
  },

  /** The whole board as JSON text. Postgres builds it, so the server spends no time on it. */
  async loadJson(boardId: string): Promise<string | undefined> {
    const [row] = await rows<{ json: string }>(
      db,
      sql`select json_build_object(
            'board', json_build_object('id', b.id, 'name', b.name, 'view', b.view),
            'columns', coalesce((
              select json_agg(json_build_object('id', c.id, 'type', c.type, 'name', c.name, 'settings', c.settings, 'position', c.position)
                order by c.position collate "C", c.id)
              from columns c where c.board_id = b.id and c.removed_at is null), '[]'::json),
            'groups', coalesce((
              select json_agg(json_build_object('id', g.id, 'name', g.name, 'position', g.position) order by g.position collate "C", g.id)
              from groups g where g.board_id = b.id
                -- A removed group comes back while it holds an item: after undo, or when another device added one.
                and (g.removed_at is null or exists (select 1 from items i where i.group_id = g.id and i.removed_at is null))), '[]'::json),
            'items', coalesce((
              select json_agg(json_build_object('id', i.id, 'groupId', i.group_id, 'name', i.name, 'notes', i.notes,
                'position', i.position, 'values', i.values) order by i.position collate "C", i.id)
              from items i where i.board_id = b.id and i.removed_at is null), '[]'::json),
            'apps', coalesce((
              select json_agg(json_build_object('id', a.id, 'name', a.name, 'definition', a.definition) order by a.created_at, a.id)
              from mini_apps a where a.board_id = b.id and a.removed_at is null), '[]'::json)
          )::text as json
          from boards b where b.id = ${boardId} and b.removed_at is null`,
    )
    return row?.json
  },

  async countIn(workspaceId: string): Promise<number> {
    const [row] = await db.select({ n: count() }).from(boards).where(and(eq(boards.workspaceId, workspaceId), isNull(boards.removedAt)))
    return row!.n
  },

  async create(input: NewBoard): Promise<boolean> {
    const boardId = input.board.id
    return db.transaction(async (tx) => {
      const made = await tx.insert(boards).values(input.board).onConflictDoNothing().returning({ id: boards.id })
      if (!made.length) return false
      if (input.columns.length) await tx.insert(columns).values(input.columns.map((c) => ({ ...c, boardId })))
      if (input.groups.length) await tx.insert(groups).values(input.groups.map((g) => ({ ...g, boardId })))
      // In pieces: one statement takes only so many values.
      for (let at = 0; at < (input.items?.length ?? 0); at += 500) await tx.insert(items).values(input.items!.slice(at, at + 500).map((i) => ({ ...i, boardId })))
      if (input.apps?.length) await tx.insert(miniApps).values(input.apps.map((a) => ({ ...a, boardId })))
      return true
    })
  },

  async update(boardId: string, change: { name?: string; view?: string; removedAt?: Date | null }) {
    await db.update(boards).set(change).where(eq(boards.id, boardId))
  },

  async findColumn(boardId: string, id: string): Promise<{ type: string; settings: unknown } | undefined> {
    const [row] = await db
      .select({ type: columns.type, settings: columns.settings })
      .from(columns)
      .where(and(eq(columns.id, id), eq(columns.boardId, boardId)))
    return row
  },
  async countColumns(boardId: string): Promise<number> {
    const [row] = await db.select({ n: count() }).from(columns).where(and(eq(columns.boardId, boardId), isNull(columns.removedAt)))
    return row!.n
  },
  async createColumn(boardId: string, column: Column): Promise<boolean> {
    return (await db.insert(columns).values({ ...column, boardId }).onConflictDoNothing().returning({ id: columns.id })).length > 0
  },
  async updateColumn(boardId: string, id: string, change: { name?: string; settings?: unknown; removedAt?: Date | null }) {
    await db.update(columns).set(change).where(and(eq(columns.id, id), eq(columns.boardId, boardId)))
  },

  async hasGroup(boardId: string, id: string): Promise<boolean> {
    return (await db.select({ id: groups.id }).from(groups).where(and(eq(groups.id, id), eq(groups.boardId, boardId)))).length > 0
  },
  async countGroups(boardId: string): Promise<number> {
    const [row] = await db.select({ n: count() }).from(groups).where(and(eq(groups.boardId, boardId), isNull(groups.removedAt)))
    return row!.n
  },
  async createGroup(boardId: string, group: { id: string; name: string; position: string }): Promise<boolean> {
    return (await db.insert(groups).values({ ...group, boardId }).onConflictDoNothing().returning({ id: groups.id })).length > 0
  },
  async renameGroup(boardId: string, id: string, name: string): Promise<boolean> {
    return (await db.update(groups).set({ name }).where(and(eq(groups.id, id), eq(groups.boardId, boardId))).returning({ id: groups.id })).length > 0
  },
  /** Only a group with nothing in it can go. It is hidden, so the removal reaches other devices too. */
  async removeEmptyGroup(boardId: string, id: string): Promise<boolean> {
    return db.transaction(async (tx) => {
      const [live] = await tx.select({ n: count() }).from(items).where(and(eq(items.groupId, id), eq(items.boardId, boardId), isNull(items.removedAt)))
      if (live!.n > 0) return false
      return (await tx.update(groups).set({ removedAt: new Date() }).where(and(eq(groups.id, id), eq(groups.boardId, boardId))).returning({ id: groups.id })).length > 0
    })
  },
})
