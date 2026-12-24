import { Hono } from 'hono'
import { bodyLimit } from 'hono/body-limit'
import { csrf } from 'hono/csrf'
import { HTTPException } from 'hono/http-exception'
import { boardsModule } from './modules/boards/index'
import { itemsModule } from './modules/items/index'
import { workspacesModule } from './modules/workspaces/index'
import type { Db } from './platform/db'
import type { Auth, Env } from './platform/http'

/** Puts the modules together. The same app runs locally, in tests, on Cloudflare and inside the installed apps. */
export function createApp(db: Db, auth: Auth) {
  const boards = boardsModule(db, workspacesModule(db))
  const items = itemsModule(db, boards.service)

  const app = new Hono<Env>()
  app.use('/api/*', bodyLimit({ maxSize: 100 * 1024 }))
  const { handler } = auth
  if (handler) app.on(['GET', 'POST'], '/api/auth/*', (c) => handler(c.req.raw))

  app.get('/api/v1/config', (c) => c.json(auth.signIn))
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
