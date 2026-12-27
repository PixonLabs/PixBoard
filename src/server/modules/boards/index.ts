import type { Db } from '../../platform/db'
import type { Workspaces } from '../workspaces/index'
import { boardAccess, boardRoutes, importRoutes } from './routes'
import { boardsService, type Boards } from './service'

export type { Boards }

export function boardsModule(db: Db, workspaces: Workspaces) {
  const service = boardsService(db, workspaces)
  return { service, access: boardAccess(service), routes: boardRoutes(service), importRoutes: importRoutes(service) }
}
