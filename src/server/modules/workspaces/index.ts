import type { Db } from '../../platform/db'
import { workspacesRepo, type Role } from './repo'

export type { Role }

export function workspacesModule(db: Db) {
  const repo = workspacesRepo(db)
  return {
    /** The workspace where a person's own boards go. Made the first time it is needed. */
    personal: async (userId: string) => (await repo.findOwned(userId)) ?? (await repo.createPersonal(userId)),
    roleIn: repo.roleIn,
  }
}
export type Workspaces = ReturnType<typeof workspacesModule>
