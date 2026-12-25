import { and, eq, inArray, isNull } from 'drizzle-orm'
import type { KeepApp } from '../../../shared/api'
import type { Column } from '../../../shared/types'
import type { Db } from '../../platform/db'
import { boards, columns, groups, items, miniApps } from '../../platform/schema'

export type Kept = Omit<KeepApp, 'columns'> & { columns: Column[]; fresh: boolean; workspaceId: string }

export const miniAppsRepo = (db: Db) => ({
  async workspaceOf(boardId: string): Promise<string | undefined> {
    const [row] = await db.select({ id: boards.workspaceId }).from(boards).where(eq(boards.id, boardId))
    return row?.id
  },
  columnsOf(boardId: string): Promise<Column[]> {
    return db
      .select({ id: columns.id, type: columns.type, name: columns.name, settings: columns.settings, position: columns.position })
      .from(columns)
      .where(and(eq(columns.boardId, boardId), isNull(columns.removedAt)))
  },

  /** All of it or nothing. False when an id belongs to another board. */
  async keep(k: Kept): Promise<boolean> {
    const { boardId } = k
    try {
      await db.transaction(async (tx) => {
        const view = `app:${k.app.id}`
        if (k.fresh) {
          await tx.insert(boards).values({ id: boardId, workspaceId: k.workspaceId, name: k.newBoard!, view })
          await tx.insert(groups).values({ id: crypto.randomUUID(), boardId, name: 'Items', position: 'a0' })
        }
        for (const c of k.columns) {
          const done = await tx
            .insert(columns)
            .values({ ...c, boardId })
            .onConflictDoUpdate({ target: columns.id, set: { name: c.name, settings: c.settings, removedAt: null }, setWhere: eq(columns.boardId, boardId) })
            .returning({ id: columns.id })
          if (!done.length) throw new Taken()
        }
        if (k.removed.length) await tx.update(columns).set({ removedAt: new Date() }).where(and(eq(columns.boardId, boardId), inArray(columns.id, k.removed)))
        if (k.items.length) {
          const [group] = await tx.select({ id: groups.id }).from(groups).where(and(eq(groups.boardId, boardId), isNull(groups.removedAt))).limit(1)
          await tx.insert(items).values(k.items.map((i) => ({ ...i, boardId, groupId: group!.id }))).onConflictDoNothing()
        }
        const saved = await tx
          .insert(miniApps)
          .values({ id: k.app.id, boardId, name: k.app.name, definition: k.app.definition })
          .onConflictDoUpdate({ target: miniApps.id, set: { name: k.app.name, definition: k.app.definition, removedAt: null }, setWhere: eq(miniApps.boardId, boardId) })
          .returning({ id: miniApps.id })
        if (!saved.length) throw new Taken()
        await tx.update(boards).set({ view }).where(eq(boards.id, boardId))
      })
      return true
    } catch (error) {
      if (error instanceof Taken) return false
      throw error
    }
  },

  async boardOf(appId: string): Promise<string | undefined> {
    const [row] = await db.select({ id: miniApps.boardId }).from(miniApps).where(eq(miniApps.id, appId))
    return row?.id
  },
  async update(id: string, change: { name?: string; removedAt?: Date | null }) {
    if (Object.keys(change).length) await db.update(miniApps).set(change).where(eq(miniApps.id, id))
  },
})

class Taken extends Error {}
