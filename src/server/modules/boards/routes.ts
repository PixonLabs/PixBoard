import { Hono } from 'hono'
import { createMiddleware } from 'hono/factory'
import { HTTPException } from 'hono/http-exception'
import { createBoard, createColumn, createGroup, updateBoard, updateColumn, updateGroup } from '../../../shared/api'
import { boardFile } from '../../../shared/board-file'
import { notFound, readBody, type Env } from '../../platform/http'
import type { Boards } from './service'

/** The one permission check. Every route under a board passes through it. */
export const boardAccess = (boards: Boards) =>
  createMiddleware<Env>(async (c, next) => {
    const role = await boards.roleOn(c.get('userId'), c.req.param('boardId')!)
    if (!role) throw notFound('Board')
    if (role === 'viewer' && c.req.method !== 'GET') throw new HTTPException(403, { message: 'You can only view this board' })
    await next()
  })

const json = (text: string) => new Response(text, { headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } })

/** Its own address: everything under /boards/ asks for a board that exists. */
export function importRoutes(boards: Boards) {
  const app = new Hono<Env>()
  app.post('/', async (c) => json(await boards.importFile(c.get('userId'), await readBody(c, boardFile))))
  return app
}

export function boardRoutes(boards: Boards) {
  const app = new Hono<Env>()
  app.get('/', async (c) => c.json(await boards.list(c.get('userId'))))
  app.post('/', async (c) => json(await boards.create(c.get('userId'), await readBody(c, createBoard))))

  app.get('/:boardId', async (c) => json(await boards.loadJson(c.req.param('boardId'))))
  app.patch('/:boardId', async (c) => {
    await boards.update(c.req.param('boardId'), await readBody(c, updateBoard))
    return c.body(null, 204)
  })

  app.post('/:boardId/columns', async (c) => {
    await boards.addColumn(c.req.param('boardId'), await readBody(c, createColumn))
    return c.body(null, 204)
  })
  app.patch('/:boardId/columns/:id', async (c) => {
    await boards.updateColumn(c.req.param('boardId'), c.req.param('id'), await readBody(c, updateColumn))
    return c.body(null, 204)
  })

  app.post('/:boardId/groups', async (c) => {
    await boards.addGroup(c.req.param('boardId'), await readBody(c, createGroup))
    return c.body(null, 204)
  })
  app.patch('/:boardId/groups/:id', async (c) => {
    await boards.renameGroup(c.req.param('boardId'), c.req.param('id'), (await readBody(c, updateGroup)).name)
    return c.body(null, 204)
  })
  app.delete('/:boardId/groups/:id', async (c) => {
    await boards.removeGroup(c.req.param('boardId'), c.req.param('id'))
    return c.body(null, 204)
  })
  return app
}
