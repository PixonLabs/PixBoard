import { and, eq } from 'drizzle-orm'
import type { Db } from '../../platform/db'
import { members, workspaces } from '../../platform/schema'

export type Role = 'owner' | 'editor' | 'viewer'

export const workspacesRepo = (db: Db) => ({
  async findOwned(userId: string): Promise<string | undefined> {
    const [row] = await db
      .select({ id: members.workspaceId })
      .from(members)
      .where(and(eq(members.userId, userId), eq(members.role, 'owner')))
      .orderBy(members.workspaceId)
      .limit(1)
    return row?.id
  },
  /** The id comes from the user, so two first requests at once still make one workspace. */
  async createPersonal(userId: string): Promise<string> {
    const id = `ws_${userId}`
    await db.transaction(async (tx) => {
      await tx.insert(workspaces).values({ id, name: 'My workspace' }).onConflictDoNothing()
      await tx.insert(members).values({ workspaceId: id, userId, role: 'owner' }).onConflictDoNothing()
    })
    return id
  },
  async roleIn(userId: string, workspaceId: string): Promise<Role | undefined> {
    const [row] = await db
      .select({ role: members.role })
      .from(members)
      .where(and(eq(members.userId, userId), eq(members.workspaceId, workspaceId)))
    return row?.role
  },
})
