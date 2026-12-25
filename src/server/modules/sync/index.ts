import type { Db } from '../../platform/db'
import type { Workspaces } from '../workspaces/index'
import { syncRepo } from './repo'
import { syncRoutes } from './routes'

export const syncModule = (db: Db, workspaces: Workspaces) => ({ routes: syncRoutes(syncRepo(db), workspaces) })
