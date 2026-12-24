import type { Db } from '../../platform/db'
import type { Boards } from '../boards/index'
import { itemRoutes } from './routes'
import { itemsService } from './service'

export const itemsModule = (db: Db, boards: Boards) => ({ routes: itemRoutes(itemsService(db, boards)) })
