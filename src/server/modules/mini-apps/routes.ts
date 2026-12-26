import { Hono } from 'hono'
import { keepApp, updateApp } from '../../../shared/api'
import { readBody, type Env } from '../../platform/http'
import type { MiniApps } from './service'

export function miniAppRoutes(apps: MiniApps) {
  const app = new Hono<Env>()
  app.post('/', async (c) => {
    await apps.keep(c.get('userId'), await readBody(c, keepApp))
    return c.body(null, 204)
  })
  app.patch('/:id', async (c) => {
    await apps.update(c.get('userId'), c.req.param('id'), await readBody(c, updateApp))
    return c.body(null, 204)
  })
  return app
}
