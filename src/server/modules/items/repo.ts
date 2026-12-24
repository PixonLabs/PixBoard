import { and, count, eq, isNull, sql } from 'drizzle-orm'
import type { Db } from '../../platform/db'
import { items } from '../../platform/schema'

export const itemsRepo = (db: Db) => {
  const one = (boardId: string, id: string) => and(eq(items.id, id), eq(items.boardId, boardId))
  return {
    async countIn(boardId: string): Promise<number> {
      const [row] = await db.select({ n: count() }).from(items).where(and(eq(items.boardId, boardId), isNull(items.removedAt)))
      return row!.n
    },
    async create(boardId: string, item: { id: string; groupId: string; name: string; position: string }): Promise<boolean> {
      return (await db.insert(items).values({ ...item, boardId }).onConflictDoNothing().returning({ id: items.id })).length > 0
    },
    async update(
      boardId: string,
      id: string,
      change: { name?: string; groupId?: string; position?: string; notes?: string; removedAt?: Date | null },
    ): Promise<boolean> {
      return (await db.update(items).set(change).where(one(boardId, id)).returning({ id: items.id })).length > 0
    },
    /** Writes one cell and leaves the others alone, so two people can edit the same item. */
    async setValue(boardId: string, id: string, columnId: string, value: unknown): Promise<boolean> {
      const next =
        value === null
          ? sql`${items.values} - ${columnId}::text`
          : sql`jsonb_set(${items.values}, array[${columnId}]::text[], ${JSON.stringify(value)}::text::jsonb)`
      return (await db.update(items).set({ values: next }).where(one(boardId, id)).returning({ id: items.id })).length > 0
    },
  }
}
