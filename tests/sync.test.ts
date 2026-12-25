import { sql } from 'drizzle-orm'
import { afterAll, beforeAll, expect, it } from 'vitest'
import { createApp } from '../src/server/app'
import { deviceModule } from '../src/server/modules/device/index'
import { openLocalDb } from '../src/server/platform/db.local'
import type { BoardData } from '../src/shared/types'
import { newId, startApp } from './helpers'

/** One installed app, with its own database. */
async function device() {
  const { db, close } = await openLocalDb()
  const app = createApp(db, await deviceModule(db), { sync: true })
  const send = async (method: string, path: string, body?: string) => {
    const res = await app.request(`/api/v1${path}`, { method, headers: { 'content-type': 'application/json' }, body })
    const text = await res.text()
    return { status: res.status, text, body: text ? JSON.parse(text) : null }
  }
  const call = (method: string, path: string, body?: unknown) => send(method, path, body === undefined ? undefined : JSON.stringify(body))
  return {
    db,
    close,
    send,
    call,
    snapshot: async () => (await send('GET', '/sync')).text,
    async board() {
      const id = newId()
      return (await call('POST', '/boards', { id, template: 'empty' })).body as BoardData
    },
    load: async (id: string) => (await call('GET', `/boards/${id}`)).body as BoardData,
    async add(b: BoardData, name: string, group = b.groups[0]!.id) {
      const id = newId()
      expect((await call('POST', `/boards/${b.board.id}/items`, { id, groupId: group, name, position: 'a0' })).status).toBe(204)
      return id
    },
  }
}
type Device = Awaited<ReturnType<typeof device>>
/** Takes what `from` has into `to`, and says whether `to` changed. */
const merge = async (from: Device, to: Device) => (await to.send('POST', '/sync', await from.snapshot())).body.changed as boolean

let a: Device
let b: Device
beforeAll(async () => {
  a = await device()
  b = await device()
})
afterAll(async () => {
  await a.close()
  await b.close()
})

const rename = (on: Device, board: string, item: string, name: string) => on.call('PATCH', `/boards/${board}/items/${item}`, { name })
const names = async (on: Device, board: string) => (await on.load(board)).items.map((i) => i.name)

it('carries boards both ways, then has nothing left to do', async () => {
  const one = await a.board()
  await a.add(one, 'from a')
  const two = await b.board()
  await b.add(two, 'from b')
  expect(await merge(a, b)).toBe(true)
  expect(await merge(b, a)).toBe(true)
  expect(await names(b, one.board.id)).toEqual(['from a'])
  expect(await names(a, two.board.id)).toEqual(['from b'])
  expect(await a.snapshot()).toBe(await b.snapshot())
  expect(await merge(a, b)).toBe(false)
  expect(await merge(b, a)).toBe(false)
  // Times keep their microseconds and don't depend on the session's time zone.
  const before = await a.snapshot()
  await a.db.execute(sql`set time zone 'Asia/Jerusalem'`)
  expect(await a.snapshot()).toBe(before)
  expect(before).toMatch(/"updated_at": "[\d-]+T[\d:]+\.\d+\+00:00"/)
})

it('keeps the newer edit, in either order', async () => {
  for (const newerFirst of [true, false]) {
    const board = await a.board()
    const item = await a.add(board, 'first')
    await merge(a, b)
    await rename(a, board.board.id, item, 'older')
    await new Promise((done) => setTimeout(done, 20))
    await rename(b, board.board.id, item, 'newer')
    if (newerFirst) {
      await merge(b, a)
      await merge(a, b)
    } else {
      await merge(a, b)
      await merge(b, a)
    }
    expect(await names(a, board.board.id)).toEqual(['newer'])
    expect(await names(b, board.board.id)).toEqual(['newer'])
  }
})

it('settles on one of two changes with the same time', async () => {
  const board = await a.board()
  const item = await a.add(board, 'start')
  await merge(a, b)
  const set = (on: Device, name: string) => on.db.execute(sql`update items set name = ${name}, updated_at = '2040-01-01' where id = ${item}`)
  await set(a, 'one')
  await set(b, 'two')
  await merge(a, b)
  await merge(b, a)
  await merge(a, b)
  expect(await names(a, board.board.id)).toEqual(await names(b, board.board.id))
  expect(await a.snapshot()).toBe(await b.snapshot())
})

it('lets an edit win over the row it edited, even with a clock that is behind', async () => {
  const board = await a.board()
  const item = await a.add(board, 'from a fast clock')
  await a.db.execute(sql`update items set updated_at = now() + interval '1 day' where id = ${item}`)
  await merge(a, b)
  await rename(b, board.board.id, item, 'edited later')
  expect(await merge(b, a)).toBe(true)
  expect(await names(a, board.board.id)).toEqual(['edited later'])
})

it('carries removals', async () => {
  const board = await a.board()
  const item = await a.add(board, 'going')
  await merge(a, b)
  await a.call('PATCH', `/boards/${board.board.id}/items/${item}`, { removed: true })
  await merge(a, b)
  expect(await names(b, board.board.id)).toEqual([])
  await b.call('PATCH', `/boards/${board.board.id}`, { removed: true })
  await merge(b, a)
  expect((await a.call('GET', `/boards/${board.board.id}`)).status).toBe(404)
})

it('shows a removed group again when another device added an item to it', async () => {
  const board = await a.board()
  const group = newId()
  await a.call('POST', `/boards/${board.board.id}/groups`, { id: group, name: 'Later', position: 'b0' })
  await merge(a, b)
  expect((await a.call('DELETE', `/boards/${board.board.id}/groups/${group}`, {})).status).toBe(204)
  expect((await a.load(board.board.id)).groups).toHaveLength(1)
  await b.add(board, 'kept', group)
  await merge(a, b)
  await merge(b, a)
  for (const on of [a, b]) {
    expect((await on.load(board.board.id)).groups.map((g) => g.id)).toContain(group)
    expect(await names(on, board.board.id)).toEqual(['kept'])
  }
})

it('refuses a newer format and anything it cannot read', async () => {
  const newer = await a.send('POST', '/sync', JSON.stringify({ format: 3 }))
  expect(newer).toMatchObject({ status: 400, body: { error: 'These boards were saved by a newer PixBoard. Update this one first.' } })
  expect((await a.send('POST', '/sync', 'not json')).status).toBe(400)
  expect((await a.send('POST', '/sync', '{"format":1}')).status).toBe(400)
})

it('takes a snapshot over the size limit of other requests', async () => {
  const big = JSON.stringify({ format: 1, boards: [], columns: [], groups: [], items: [], pad: 'x'.repeat(200 * 1024) })
  expect((await a.send('POST', '/sync', big)).body).toEqual({ changed: false })
  expect((await a.send('POST', '/boards', big)).status).toBe(413)
})

it('is not there on a hosted server', async () => {
  const hosted = await startApp()
  const person = await hosted.person('dana')
  expect((await person('GET', '/sync')).status).toBe(404)
  expect((await person('POST', '/sync', {})).status).toBe(404)
  await hosted.close()
})

it('carries mini apps, and reads a file from before there were any', async () => {
  const boardId = newId()
  const app = { format: 1, name: 'Bar', screens: [{ id: 'main', name: 'Main', parts: ['p'] }], parts: [{ id: 'p', type: 'progress' }] }
  const keep = { boardId, newBoard: 'Apps', app: { id: newId(), name: 'Bar', definition: app }, columns: [], removed: [], items: [] }
  expect((await a.call('POST', '/apps', keep)).status).toBe(204)
  expect(await merge(a, b)).toBe(true)
  expect((await b.load(boardId)).apps.map((x) => x.name)).toEqual(['Bar'])
  expect((await b.send('POST', '/sync', '{"format":1,"boards":[],"columns":[],"groups":[],"items":[]}')).body).toEqual({ changed: false })
})
