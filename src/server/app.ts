import { Hono } from 'hono'
import { bodyLimit } from 'hono/body-limit'
import { csrf } from 'hono/csrf'
import { HTTPException } from 'hono/http-exception'
import type { AppConfig } from '../shared/types'
import { authModule, type AuthSettings } from './modules/auth/index'
import { boardsModule } from './modules/boards/index'
import { itemsModule } from './modules/items/index'
import { workspacesModule } from './modules/workspaces/index'
import type { Db } from './platform/db'
import type { Env } from './platform/http'

/** Puts the modules together. The same app runs locally, in tests and on Cloudflare. */
export function createApp(db: Db, settings: AuthSettings) {
  const auth = authModule(db, settings)
  const boards = boardsModule(db, workspacesModule(db))
  const items = itemsModule(db, boards.service)

  const app = new Hono<Env>()
  app.use('/api/*', bodyLimit({ maxSize: 100 * 1024 }))
  app.on(['GET', 'POST'], '/api/auth/*', (c) => auth.handler(c.req.raw))

  app.get('/api/v1/config', (c) => c.json<AppConfig>({ google: Boolean(settings.google), localSignIn: Boolean(settings.localSignIn) }))
  app.use('/api/v1/boards/*', csrf(), auth.requireUser)
  app.use('/api/v1/boards/:boardId/*', boards.access)
  app.route('/api/v1/boards', boards.routes)
  app.route('/api/v1/boards', items.routes)

  app.all('/api/*', (c) => c.json({ error: 'Not found' }, 404))
  app.onError((error, c) => {
    if (error instanceof HTTPException) return c.json({ error: error.message || 'Request refused' }, error.status)
    console.error(error)
    return c.json({ error: 'Something went wrong on the server' }, 500)
  })
  return app
}
