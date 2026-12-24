import { Hono } from 'hono'
import { createItem, setValue, updateItem } from '../../../shared/api'
import { readBody, type Env } from '../../platform/http'
import type { Items } from './service'

export function itemRoutes(items: Items) {
  const app = new Hono<Env>()
  app.post('/:boardId/items', async (c) => {
    await items.create(c.req.param('boardId'), await readBody(c, createItem))
    return c.body(null, 204)
  })
  app.patch('/:boardId/items/:id', async (c) => {
    await items.update(c.req.param('boardId'), c.req.param('id'), await readBody(c, updateItem))
    return c.body(null, 204)
  })
  app.put('/:boardId/items/:id/values/:columnId', async (c) => {
    await items.setValue(c.req.param('boardId'), c.req.param('id'), c.req.param('columnId'), (await readBody(c, setValue)).value)
    return c.body(null, 204)
  })
  return app
}
