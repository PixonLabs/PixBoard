import type { Db } from '../../platform/db'
import type { Boards } from '../boards/index'
import type { Workspaces } from '../workspaces/index'
import { miniAppRoutes } from './routes'
import { miniAppsService } from './service'

export const miniAppsModule = (db: Db, workspaces: Workspaces, boards: Boards) => ({ routes: miniAppRoutes(miniAppsService(db, workspaces, boards)) })
