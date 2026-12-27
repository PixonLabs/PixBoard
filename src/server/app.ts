import { Hono } from 'hono'
import { bodyLimit } from 'hono/body-limit'
import { csrf } from 'hono/csrf'
import { HTTPException } from 'hono/http-exception'
import { BOARD_FILE_SIZE } from '../shared/board-file'
import { boardsModule } from './modules/boards/index'
import { miniAppsModule } from './modules/mini-apps/index'
import { itemsModule } from './modules/items/index'
import { syncModule } from './modules/sync/index'
import { workspacesModule } from './modules/workspaces/index'
import type { Db } from './platform/db'
import type { Auth, Env } from './platform/http'

/** Puts the modules together. The same app runs locally, in tests, on Cloudflare and inside the installed apps. */
export function createApp(db: Db, auth: Auth, { sync = false } = {}) {
  const workspaces = workspacesModule(db)
  const boards = boardsModule(db, workspaces)
  const items = itemsModule(db, boards.service)

  const app = new Hono<Env>()
  const limit = bodyLimit({ maxSize: 100 * 1024 })
  // A kept app can carry the code of custom screens.
  const appLimit = bodyLimit({ maxSize: 600 * 1024 })
  const fileLimit = bodyLimit({ maxSize: BOARD_FILE_SIZE })
  // A snapshot holds every board, so it is as big as they are.
  app.use('/api/*', (c, next) => (sync && c.req.path === '/api/v1/sync' ? next() : (c.req.path === '/api/v1/import' ? fileLimit : c.req.path.startsWith('/api/v1/apps') ? appLimit : limit)(c, next)))
  const { handler } = auth
  if (handler) app.on(['GET', 'POST'], '/api/auth/*', (c) => handler(c.req.raw))

  app.get('/api/v1/config', (c) => c.json(auth.signIn))
  app.use('/api/v1/boards/*', csrf(), auth.requireUser)
  app.use('/api/v1/boards/:boardId/*', boards.access)
  app.route('/api/v1/boards', boards.routes)
  app.route('/api/v1/boards', items.routes)
  app.use('/api/v1/import', csrf(), auth.requireUser)
  app.route('/api/v1/import', boards.importRoutes)
  app.use('/api/v1/apps/*', csrf(), auth.requireUser)
  app.route('/api/v1/apps', miniAppsModule(db, workspaces, boards.service).routes)

  // Only for an installed app, which has one person. Online, the ids in a snapshot could name someone else's rows.
  if (sync) {
    app.use('/api/v1/sync', auth.requireUser)
    app.route('/api/v1/sync', syncModule(db, workspaces).routes)
  }

  app.all('/api/*', (c) => c.json({ error: 'Not found' }, 404))
  app.onError((error, c) => {
    if (error instanceof HTTPException) return c.json({ error: error.message || 'Request refused' }, error.status)
    console.error(error)
    return c.json({ error: 'Something went wrong on the server' }, 500)
  })
  return app
}
