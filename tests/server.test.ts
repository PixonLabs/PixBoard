import { sql } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { positionAfter } from '../src/shared/position'
import type { BoardData } from '../src/shared/types'
import { newId, startApp } from './helpers'

let t: Awaited<ReturnType<typeof startApp>>
type Call = Awaited<ReturnType<typeof t.person>>
let dana: Call
let omer: Call
beforeAll(async () => {
  t = await startApp()
  dana = await t.person('dana')
  omer = await t.person('omer')
})
afterAll(() => t.close())

async function makeBoard(call: Call, template: string) {
  const id = newId()
  const res = await call('POST', '/boards', { id, template })
  expect(res.status).toBe(200)
  return res.body as BoardData
}
const load = async (call: Call, id: string) => (await call('GET', `/boards/${id}`)).body as BoardData
async function addItem(call: Call, b: BoardData, name: string, group = 0) {
  const id = newId()
  const fresh = await load(call, b.board.id)
  const res = await call('POST', `/boards/${b.board.id}/items`, { id, groupId: b.groups[group]!.id, name, position: positionAfter(fresh.items) })
  expect(res.status).toBe(204)
  return id
}
const col = (b: BoardData, type: string) => b.columns.find((c) => c.type === type)!.id

describe('sign-in', () => {
  it('refuses strangers', async () => {
    expect((await t.app.request('/api/v1/boards')).status).toBe(401)
    expect((await t.app.request('/api/v1/boards/some-board-id')).status).toBe(401)
  })
  it('tells the screen which ways to sign in exist', async () => {
    expect(await (await t.app.request('/api/v1/config')).json()).toEqual({ google: false, localSignIn: true })
  })
})

describe('the type column', () => {
  it('takes a type from its list, with a parent, and refuses another', async () => {
    const b = await makeBoard(dana, 'empty')
    const base = `/boards/${b.board.id}`
    const column = newId()
    await dana('POST', `${base}/columns`, { id: column, type: 'level', name: 'Type', position: 'a0' })
    expect((await dana('PATCH', `${base}/columns/${column}`, { settings: { options: [{ id: 'lesson', name: 'Lesson', color: 0 }] } })).status).toBe(204)
    const id = await addItem(dana, b, 'Fractions')
    const set = (value: object) => dana('PUT', `${base}/items/${id}/values/${column}`, { value })
    expect((await set({ type: 'lesson', parent: newId() })).status).toBe(204)
    expect((await set({ type: 'chapter' })).status).toBe(400)
  })
})

describe('boards', () => {
  it('starts from each template with its columns and groups', async () => {
    const shop = await makeBoard(dana, 'shopping-list')
    expect(shop.board.view).toBe('checklist')
    expect(shop.columns.map((c) => c.name)).toEqual(['Got it', 'Quantity', 'Store'])
    expect(shop.groups.map((g) => g.name)).toEqual(['Fruit and vegetables', 'Dairy and eggs', 'Pantry'])
    expect((await makeBoard(dana, 'study-plan')).columns).toHaveLength(4)
    expect((await makeBoard(dana, 'empty')).groups).toHaveLength(1)
    expect((await dana('POST', '/boards', { id: newId(), template: 'nope' })).status).toBe(400)
  })
  it('renames, removes and brings back a board', async () => {
    const { board } = await makeBoard(dana, 'empty')
    await dana('PATCH', `/boards/${board.id}`, { name: 'רשימה', view: 'kanban' })
    expect((await load(dana, board.id)).board).toMatchObject({ name: 'רשימה', view: 'kanban' })
    await dana('PATCH', `/boards/${board.id}`, { removed: true })
    expect((await dana('GET', `/boards/${board.id}`)).status).toBe(404)
    await dana('PATCH', `/boards/${board.id}`, { removed: false })
    expect((await dana('GET', `/boards/${board.id}`)).status).toBe(200)
  })
  it('lists boards with the state of every item, in screen order', async () => {
    const noa = await t.person('noa')
    const b = await makeBoard(noa, 'study-plan')
    const second = await addItem(noa, b, 'In group two', 1)
    await addItem(noa, b, 'In group one', 0)
    await noa('PUT', `/boards/${b.board.id}/items/${second}/values/${col(b, 'status')}`, { value: 'stuck' })
    expect((await noa('GET', '/boards')).body).toEqual([{ id: b.board.id, name: 'Study plan', stateType: 'status', stateSettings: {}, apps: [], states: [null, 'stuck'] }])
  })
})

describe('items and cells', () => {
  it('saves each cell on its own and clears it', async () => {
    const b = await makeBoard(dana, 'study-plan')
    const id = await addItem(dana, b, 'Read chapter 1')
    const cell = (type: string, value: unknown) => dana('PUT', `/boards/${b.board.id}/items/${id}/values/${col(b, type)}`, { value })
    // At the same time, as two people would.
    const saves = await Promise.all([cell('status', 'doing'), cell('date', '2026-12-27'), cell('number', 90)])
    expect(saves.map((s) => s.status)).toEqual([204, 204, 204])
    expect((await load(dana, b.board.id)).items[0]!.values).toEqual({ [col(b, 'status')]: 'doing', [col(b, 'date')]: '2026-12-27', [col(b, 'number')]: 90 })
    await cell('date', null)
    expect((await load(dana, b.board.id)).items[0]!.values).not.toHaveProperty(col(b, 'date'))
  })
  it('refuses values that do not fit the column', async () => {
    const b = await makeBoard(dana, 'study-plan')
    const id = await addItem(dana, b, 'x')
    for (const [type, value] of [['status', 'purple'], ['date', '2026-02-31'], ['number', '90'], ['tag', 'not-an-option']] as const) {
      expect((await dana('PUT', `/boards/${b.board.id}/items/${id}/values/${col(b, type)}`, { value })).status, type).toBe(400)
    }
    expect((await load(dana, b.board.id)).items[0]!.values).toEqual({})
  })
  it('edits, moves, removes and brings back an item', async () => {
    const b = await makeBoard(dana, 'shopping-list')
    const id = await addItem(dana, b, 'Milk')
    const url = `/boards/${b.board.id}/items/${id}`
    await dana('PATCH', url, { name: 'Oat milk', notes: 'Two cartons', groupId: b.groups[1]!.id })
    expect((await load(dana, b.board.id)).items[0]).toMatchObject({ name: 'Oat milk', notes: 'Two cartons', groupId: b.groups[1]!.id })
    await dana('PATCH', url, { removed: true })
    expect((await load(dana, b.board.id)).items).toEqual([])
    await dana('PATCH', url, { removed: false })
    expect((await load(dana, b.board.id)).items).toHaveLength(1)
  })
  it('refuses empty names and broken requests', async () => {
    const b = await makeBoard(dana, 'empty')
    const bad = await dana('POST', `/boards/${b.board.id}/items`, { id: newId(), groupId: b.groups[0]!.id, name: '  ', position: 'a0' })
    expect(bad.status).toBe(400)
    expect((await dana('POST', `/boards/${b.board.id}/items`)).status).toBe(400)
  })
})

describe('columns and groups', () => {
  it('keeps the values of a removed column, so undo is complete', async () => {
    const b = await makeBoard(dana, 'shopping-list')
    const id = await addItem(dana, b, 'Eggs')
    const qty = col(b, 'number')
    await dana('PUT', `/boards/${b.board.id}/items/${id}/values/${qty}`, { value: 12 })
    await dana('PATCH', `/boards/${b.board.id}/columns/${qty}`, { removed: true })
    expect((await load(dana, b.board.id)).columns).toHaveLength(2)
    await dana('PATCH', `/boards/${b.board.id}/columns/${qty}`, { removed: false })
    const after = await load(dana, b.board.id)
    expect(after.columns).toHaveLength(3)
    expect(after.items[0]!.values[qty]).toBe(12)
  })
  it('adds a column and a tag option, then uses it', async () => {
    const b = await makeBoard(dana, 'empty')
    const id = newId()
    const base = `/boards/${b.board.id}`
    expect((await dana('POST', `${base}/columns`, { id, type: 'tag', name: 'Topic', position: 'a5' })).status).toBe(204)
    expect((await dana('PATCH', `${base}/columns/${id}`, { settings: { options: [{ id: 'x', name: 'Home', color: 16 }] } })).status).toBe(400)
    expect((await dana('PATCH', `${base}/columns/${id}`, { settings: { options: [{ id: 'x', name: 'Home', color: 1 }] } })).status).toBe(204)
    const item = await addItem(dana, b, 'Paint')
    expect((await dana('PUT', `${base}/items/${item}/values/${id}`, { value: 'x' })).status).toBe(204)
    expect((await dana('POST', `${base}/columns`, { id: newId(), type: 'nope', name: 'X', position: 'a6' })).status).toBe(400)
  })
  it('removes only empty groups', async () => {
    const b = await makeBoard(dana, 'shopping-list')
    await addItem(dana, b, 'Milk', 1)
    expect((await dana('DELETE', `/boards/${b.board.id}/groups/${b.groups[1]!.id}`)).status).toBe(400)
    expect((await dana('DELETE', `/boards/${b.board.id}/groups/${b.groups[2]!.id}`)).status).toBe(204)
    expect((await load(dana, b.board.id)).groups).toHaveLength(2)
  })
})

describe('permissions', () => {
  it('hides a board from everyone else', async () => {
    const b = await makeBoard(dana, 'shopping-list')
    const item = await addItem(dana, b, 'Secret')
    const base = `/boards/${b.board.id}`
    const tries = [
      await omer('GET', base),
      await omer('PATCH', base, { name: 'Mine now' }),
      await omer('POST', `${base}/items`, { id: newId(), groupId: b.groups[0]!.id, name: 'x', position: 'a9' }),
      await omer('PATCH', `${base}/items/${item}`, { name: 'x' }),
      await omer('PUT', `${base}/items/${item}/values/${col(b, 'checkbox')}`, { value: true }),
      await omer('POST', `${base}/columns`, { id: newId(), type: 'text', name: 'x', position: 'a9' }),
      await omer('PATCH', `${base}/columns/${col(b, 'checkbox')}`, { removed: true }),
      await omer('DELETE', `${base}/groups/${b.groups[2]!.id}`),
    ]
    expect(tries.map((r) => r.status)).toEqual(tries.map(() => 404))
    expect((await omer('GET', '/boards')).body).toEqual([])
  })
  it("cannot reach another board's items through your own board", async () => {
    const hers = await makeBoard(dana, 'shopping-list')
    const item = await addItem(dana, hers, 'Secret')
    const his = await makeBoard(omer, 'shopping-list')
    const base = `/boards/${his.board.id}`
    expect((await omer('PATCH', `${base}/items/${item}`, { name: 'x' })).status).toBe(404)
    expect((await omer('PATCH', `${base}/columns/${col(hers, 'tag')}`, { name: 'x' })).status).toBe(404)
    expect((await omer('POST', `${base}/items`, { id: newId(), groupId: hers.groups[0]!.id, name: 'x', position: 'a1' })).status).toBe(404)
    expect((await omer('POST', `${base}/items`, { id: item, groupId: his.groups[0]!.id, name: 'x', position: 'a1' })).status).toBe(400)
    expect((await load(dana, hers.board.id)).items[0]!.name).toBe('Secret')
  })
  it('lets a viewer look but not change', async () => {
    const b = await makeBoard(dana, 'empty')
    await t.db.execute(sql`insert into members (workspace_id, user_id, role)
      select b.workspace_id, u.id, 'viewer' from boards b, "user" u where b.id = ${b.board.id} and u.email = 'omer@test.local'`)
    expect((await omer('GET', `/boards/${b.board.id}`)).status).toBe(200)
    expect((await omer('PATCH', `/boards/${b.board.id}`, { name: 'x' })).status).toBe(403)
  })
})
