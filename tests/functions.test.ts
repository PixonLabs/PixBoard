import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { describe, expect, it, vi } from 'vitest'
import { compileFunctions } from '../src/blocks/pages/compile'
import { changesOf, itemsOf, trashCount, workedColumns, workedKeys } from '../src/blocks/pages/functions'
import { boardTypes } from '../src/blocks/pages/types'
import { checkApp } from '../src/blocks/parts/check'
import { answer, isAllowed, isOff, ran, thingsOf, toAsk } from '../src/web/features/board/allowed'
import { applyAll } from '../src/web/features/board/changes'
import { boardRows } from '../src/server/modules/boards/import'
import { readBoardFile, writeBoardFile } from '../src/shared/board-file'
import { withKeys, type AppFunction, type ReactApp } from '../src/shared/mini-app'
import type { BoardData, Column, Item } from '../src/shared/types'

const column = (id: string, type: string, name: string, settings: unknown = {}): Column => ({ id, type, name, settings, position: 'a0' })
const columns = [column('h', 'number', 'Hours', { prefix: '', suffix: '' }), column('s', 'tag', 'Stage', { options: [{ id: 'open', name: 'Open', color: 0 }, { id: 'done', name: 'Done', color: 1 }] }), column('d', 'date', 'Day')]
const item = (id: string, name: string, values: Record<string, unknown> = {}): Item => ({ id, name, groupId: 'g', notes: '', position: id === 'a' ? 'a0' : 'a1', values })
const board: BoardData = { board: { id: 'b', name: 'B', view: 'table' }, columns, groups: [{ id: 'g', name: 'Items', position: 'a0' }], items: [item('a', 'Sewing machine', { h: 2, s: 'open' }), item('z', 'Lamp')], apps: [] }

const fn = (over: Partial<AppFunction> & Pick<AppFunction, 'name' | 'kind'>): AppFunction => ({ title: over.name, about: 'About it', examples: [], ...over })
const price = fn({ name: 'price', title: 'Price', kind: 'value', gives: 'money' })
const spent = fn({ name: 'spent', kind: 'total', gives: 'number' })
const plan = fn({ name: 'plan', kind: 'action', changes: ['day', 'stage', 'name', 'add', 'trash'] })
const stamp = fn({ name: 'stamp', kind: 'rule', changes: ['day'], on: ['stage', 'add'] })
const app = (list = [price, spent, plan, stamp], over: object = {}): ReactApp => ({
  format: 3,
  name: 'Repairs',
  keys: { hours: 'h', stage: 's', day: 'd' },
  screens: [{ id: 'm', name: 'Main', about: 'All', code: 'export default () => null' }],
  functions: { code: 'export const price = () => null', list },
  ...over,
})
const errors = (value: unknown) => checkApp(value, columns).errors.join('; ')

describe('apps with functions', () => {
  it('are checked against the board', () => {
    expect(checkApp(app(), columns)).toEqual({ app: app(), errors: [] })
    expect(checkApp({ ...app(), format: 2 }, columns).app).toBeUndefined()
    expect(checkApp({ ...app(), functions: undefined }, columns).app).toBeUndefined()
    expect(errors(app([price, price]))).toContain('used twice')
    expect(errors(app([{ ...price, name: 'hours' }]))).toContain('used twice')
    expect(errors(app([{ ...price, gives: undefined }]))).toContain('gives')
    expect(errors(app([{ ...spent, gives: undefined }]))).toContain('gives')
    expect(errors(app([{ ...stamp, on: undefined }]))).toContain('"on"')
    expect(errors(app([{ ...plan, changes: ['cost'] }]))).toContain('no column "cost"')
    expect(errors(app([{ ...stamp, on: ['cost'] }]))).toContain('no column "cost"')
    expect(checkApp(app([price], { functions: { code: 'x'.repeat(31_000), list: [] } }), columns).app).toBeUndefined()
    const source = { as: 'days', about: 'Holidays', url: 'https://example.com/days.json', every: 'day' }
    expect(errors(app([price], { sources: [source] }))).toBe('')
    for (const url of ['http://example.com', 'https://192.168.0.1/x', 'https://localhost/x']) expect(checkApp(app([price], { sources: [{ ...source, url }] }), columns).app, url).toBeUndefined()
  })
  it('lose a removed column from what their functions name', () => {
    const left = withKeys(app(), { hours: 'h', day: 'd' })
    expect(left.functions!.list.find((f) => f.name === 'stamp')!.on).toEqual(['add'])
    expect(left.functions!.list.find((f) => f.name === 'plan')!.changes).toEqual(['day', 'name', 'add', 'trash'])
  })
  it('give pages a column for each value, and say so in the types', () => {
    expect(workedKeys(app())).toEqual({ price: 'fn:price' })
    expect(workedColumns(app())).toMatchObject([{ id: 'fn:price', type: 'money', name: 'Price' }])
    const types = boardTypes(columns, app().keys, app().functions!.list)
    expect(types).toContain('price: { amount: number; currency: string } | null // "Price", worked out by a function, read only')
    expect(types).toContain('//   spent: number | null')
    expect(types).toContain("run('plan')")
    expect(types).not.toContain("run('stamp')")
    expect(itemsOf(app(), board)[0]).toEqual({ id: 'a', name: 'Sewing machine', hours: 2, stage: { id: 'open', name: 'Open', color: 0 }, day: null })
  })
  it('compile without a guard, and say which line is wrong', () => {
    const js = compileFunctions("import { addDays } from 'pixboard/functions'\nexport const next = (item: { day: string }) => addDays(item.day, 1)")
    const exports: { next?: (item: unknown) => unknown } = {}
    new Function('require', 'exports', js)(() => ({ addDays: () => 'x' }), exports)
    expect(exports.next!({})).toBe('x')
    expect(js).not.toContain('__tick')
    expect(() => compileFunctions('const a = 1\nconst a = 2')).toThrow(/^Line 2: /)
  })
})

describe('the changes a function asks for', () => {
  const of = (list: unknown, f = plan) => changesOf(app(), board, f, list)
  it('become changes by column id', () => {
    expect(of([{ item: 'a', set: { day: '2027-01-04', stage: { id: 'done' }, name: ' Iron ' } }, { item: 'z', set: { stage: null } }, { add: 'Chair', set: { day: null, stage: 'open' } }, { trash: 'z' }])).toEqual([
      { do: 'set', item: 'a', column: 'd', value: '2027-01-04' },
      { do: 'set', item: 'a', column: 's', value: 'done' },
      { do: 'rename', item: 'a', name: 'Iron' },
      { do: 'set', item: 'z', column: 's', value: null },
      { do: 'add', name: 'Chair', values: { s: 'open' } },
      { do: 'trash', item: 'z' },
    ])
    expect(of(undefined)).toEqual([])
  })
  it('are refused as a whole for one wrong entry', () => {
    const fine = { item: 'a', set: { day: '2027-01-04' } }
    const refused: [unknown, string, AppFunction?][] = [
      [{ item: 'a', set: { day: 'soon' } }, 'does not fit'],
      [{ item: 'a', set: { stage: 'gone' } }, 'does not fit'],
      [{ item: 'a', set: { hours: 3 } }, 'may not change "hours"'],
      [{ item: 'a', set: { cost: 3 } }, 'no column "cost"'],
      [{ item: 'a', set: { price: 3 } }, "can't be set"],
      [{ item: 'x', set: { day: null } }, 'no item'],
      [{ trash: 'x' }, 'no item'],
      [{ trash: 'a' }, 'may not change "trash"', stamp],
      [{ add: 'New' }, 'may not change "add"', stamp],
      [{ item: 'a', set: { name: 'x' } }, 'may not change "name"', stamp],
      [{ item: 'a', set: { name: '' } }, 'not a name'],
      [{ purge: 'a' }, 'not a change'],
      [{ item: 'a', set: {}, also: 1 }, 'not a change'],
    ]
    for (const [entry, why, f] of refused) expect(() => of([fine, entry], f), why).toThrow(why)
    expect(() => of({})).toThrow('at most 200')
    expect(() => of(Array(201).fill(fine))).toThrow('at most 200')
  })
  it('are done together, and all taken back', () => {
    let items = board.items
    const set = (id: string, c: string, value: unknown) => {
      items = items.map((i) => (i.id === id ? { ...i, values: value === null ? Object.fromEntries(Object.entries(i.values).filter(([k]) => k !== c)) : { ...i.values, [c]: value } } : i))
    }
    const changes = of([{ item: 'a', set: { stage: 'done', name: 'Iron' } }, { item: 'z', set: { stage: null } }, { add: 'Chair' }, { trash: 'z' }])
    expect(trashCount(changes, board)).toBe(1)
    const done = applyAll(board, changes, {
      set,
      rename: (id, name) => void (items = items.map((i) => (i.id === id ? { ...i, name } : i))),
      add: (made) => void (items = [...items, made]),
      remove: (gone) => void (items = items.filter((i) => i.id !== gone.id)),
      restore: (back) => void (items = [...items, back]),
    })
    // The empty cell that was to be emptied counts for nothing.
    expect(done.count).toBe(4)
    expect(items.map((i) => i.name)).toEqual(['Iron', 'Chair'])
    done.undo()
    expect([...items].sort((a, b) => a.id.localeCompare(b.id))).toEqual(board.items)
  })
})

it('keeps what a person agreed to, and switches off a rule that keeps failing', () => {
  const store = () => {
    const kept = new Map<string, string>()
    return { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v), removeItem: (k: string) => void kept.delete(k) }
  }
  vi.stubGlobal('localStorage', store())
  vi.stubGlobal('sessionStorage', store())
  const [rule] = thingsOf(app())
  expect(toAsk('r', app())).toEqual([rule])
  answer('r', [rule!], [])
  expect([toAsk('r', app()), isAllowed('r', rule!)]).toEqual([[], true])
  // A changed text is a new thing to agree to.
  expect(toAsk('r', app([{ ...stamp, about: 'More' }]))).toHaveLength(1)
  expect([ran('r', 'stamp', false), ran('r', 'stamp', false), ran('r', 'stamp', true), ran('r', 'stamp', false), ran('r', 'stamp', false), ran('r', 'stamp', false)]).toEqual([false, false, false, false, false, true])
  expect(isOff('r', 'stamp')).toBe(true)
  expect(toAsk('r', app())).toEqual([rule])
  answer('r', [], [rule!])
  expect([toAsk('r', app()), isAllowed('r', rule!)]).toEqual([[], false])
  vi.unstubAllGlobals()
})

it('keeps functions through a board file', () => {
  const file = readBoardFile(writeBoardFile({ ...board, board: { ...board.board, view: 'app:r' }, apps: [{ id: 'r', name: 'Repairs', definition: app() }] }))
  const rows = boardRows(file)
  const kept = rows.apps[0]!.definition as ReactApp
  expect(kept.functions).toEqual(app().functions)
  expect(kept.keys).toEqual(Object.fromEntries(Object.entries(app().keys).map(([key, id]) => [key, rows.columns[columns.findIndex((c) => c.id === id)]!.id])))
  expect(checkApp(kept, rows.columns).errors).toEqual([])
})

it('allows the one inline script of the functions frame by its own hash, in the window too', () => {
  const page = readFileSync('public/functions.html', 'utf8')
  const hash = `'sha256-${createHash('sha256').update(/<script>([\s\S]*?)<\/script>/.exec(page)![1]!).digest('base64')}'`
  expect(page.match(/'sha256-[^']*'/g)).toEqual([hash])
  expect(readFileSync('src/desktop/main.ts', 'utf8')).toContain(hash)
})
