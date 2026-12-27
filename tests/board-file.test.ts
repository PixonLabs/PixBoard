import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { readBoardFile, writeBoardFile } from '../src/shared/board-file'
import type { BoardData } from '../src/shared/types'
import { startApp } from './helpers'

let t: Awaited<ReturnType<typeof startApp>>
let dana: Awaited<ReturnType<typeof t.person>>
beforeAll(async () => {
  t = await startApp()
  dana = await t.person('dana')
})
afterAll(() => t.close())

const file = {
  pixboard: 1,
  board: { name: 'Courses', view: 'app:a' },
  columns: [
    { id: 'kind', type: 'level', name: 'Type', settings: { options: [{ id: 'course', name: 'Course', color: 0 }, { id: 'lesson', name: 'Lesson', color: 1, inside: 'course' }] } },
    { id: 'done', type: 'checkbox', name: 'Done' },
  ],
  groups: [{ id: 'g', name: 'Math' }],
  items: [
    { id: 'c', groupId: 'g', name: 'Algebra', values: { kind: { type: 'course' } } },
    { id: 'l', groupId: 'g', name: 'Fractions', notes: 'page 3', values: { kind: { type: 'lesson', parent: 'c' }, done: true, gone: 'x' } },
  ],
  apps: [{ id: 'a', name: 'Study', definition: { format: 1, name: 'Study', screens: [{ id: 's', name: 'Main', parts: ['p'] }], parts: [{ id: 'p', type: 'table', columns: ['done'] }] } }],
}

describe('board files', () => {
  it('imports a board as a new one, and exports it back', async () => {
    const res = await dana('POST', '/import', file)
    expect(res.status).toBe(200)
    const b = res.body as BoardData
    const [kind, done] = b.columns.map((c) => c.id) as [string, string]
    const [course, lesson] = b.items
    expect(lesson).toMatchObject({ name: 'Fractions', notes: 'page 3', values: { [kind]: { type: 'lesson', parent: course!.id }, [done]: true } })
    expect(Object.keys(lesson!.values)).toHaveLength(2)
    expect(b.board.view).toBe(`app:${b.apps[0]!.id}`)
    expect((b.apps[0]!.definition as { parts: { columns: string[] }[] }).parts[0]!.columns).toEqual([done])

    // The export of that board imports again, with ids of its own.
    const again = (await dana('POST', '/import', JSON.parse(writeBoardFile(b)))).body as BoardData
    expect(again.board.id).not.toBe(b.board.id)
    expect(again.items.map((i) => i.name)).toEqual(['Algebra', 'Fractions'])
    expect(again.items[0]!.id).not.toBe(course!.id)
  })

  it('takes a large board', async () => {
    const items = Array.from({ length: 2000 }, (_, i) => ({ name: `Item ${i} ${'x'.repeat(100)}` }))
    const res = await dana('POST', '/import', { pixboard: 1, board: { name: 'Big' }, columns: [], items })
    expect((res.body as BoardData).items).toHaveLength(2000)
  })

  it('points the keys of an app made of pages at the new columns, and leaves its code alone', async () => {
    const page = { format: 2, name: 'Study', keys: { done: 'done-column' }, screens: [{ id: 's', name: 'Main', about: 'A list', code: "const c = 'done-column'" }] }
    const made = (await dana('POST', '/import', { ...file, board: { name: 'Pages', view: 'app:a' }, columns: [{ id: 'done-column', type: 'checkbox', name: 'Done' }], items: [], apps: [{ id: 'a', name: 'Study', definition: page }] })).body as BoardData
    const done = made.columns[0]!.id
    expect(made.apps[0]!.definition).toMatchObject({ keys: { done }, screens: [{ code: "const c = 'done-column'" }] })
    const again = (await dana('POST', '/import', JSON.parse(writeBoardFile(made)))).body as BoardData
    expect(again.apps[0]!.definition).toMatchObject({ keys: { done: again.columns[0]!.id } })
  })

  it('refuses a file that is not a board', async () => {
    expect((await dana('POST', '/import', { hello: 1 })).status).toBe(400)
    expect((await dana('POST', '/import', { ...file, columns: [{ id: 'x', type: 'nope', name: 'X' }] })).status).toBe(400)
  })
})

it('says plainly that a wrong file is not a board', () => {
  for (const text of ['# PixBoard AI models', '{"hello":1}', 'null']) expect(() => readBoardFile(text)).toThrow('not a PixBoard board')
  expect(readBoardFile(JSON.stringify(file)).items).toHaveLength(2)
})
