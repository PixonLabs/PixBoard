import { Hono } from 'hono'
import { z } from 'zod'
import { badRequest, type Env } from '../../platform/http'
import type { Workspaces } from '../workspaces/index'
import type { syncRepo } from './repo'

const list = z.array(z.record(z.string(), z.unknown()))
const snapshot = z.object({ format: z.literal([1, 2]), boards: list, columns: list, groups: list, items: list, mini_apps: list.optional() })
const UNREADABLE = "The boards in Google Drive can't be read. PixBoard left them as they are."

export function syncRoutes(repo: ReturnType<typeof syncRepo>, workspaces: Workspaces) {
  const app = new Hono<Env>()
  app.get('/', async (c) => {
    const text = await repo.snapshot(await workspaces.personal(c.get('userId')))
    return new Response(text, { headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } })
  })
  app.post('/', async (c) => {
    // The text itself goes to Postgres. This only checks its shape.
    const text = await c.req.text()
    let data: unknown
    try {
      data = JSON.parse(text)
    } catch {
      throw badRequest(UNREADABLE)
    }
    if (Number((data as { format?: unknown } | null)?.format) > 2) throw badRequest('These boards were saved by a newer PixBoard. Update this one first.')
    if (!snapshot.safeParse(data).success) throw badRequest(UNREADABLE)
    return c.json({ changed: await repo.merge(await workspaces.personal(c.get('userId')), text) })
  })
  return app
}
