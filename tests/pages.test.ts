import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { findColumnType, columnTypes } from '../src/blocks/columns/registry'
import { compilePage } from '../src/blocks/pages/compile'
import { keysFor } from '../src/blocks/pages/keys'
import { makeTick, NEVER_ENDS } from '../src/blocks/pages/kit/guard'
import { fromPage, SAVED_SIZE, withSaved } from '../src/blocks/pages/messages'
import { madeUp } from '../src/blocks/pages/try-page'
import { checkApp } from '../src/blocks/parts/check'
import type { Column } from '../src/shared/types'

const column = (id: string, type: string, name: string, settings: unknown = {}): Column => ({ id, type, name, settings, position: 'a0' })

describe('keys', () => {
  it('names each column once, keeps the names it has, and drops none', () => {
    const columns = [column('a', 'date', 'Due date'), column('b', 'date', 'due DATE'), column('c', 'text', 'עלות'), column('d', 'text', 'Name'), column('e', 'text', 'constructor'), column('f', 'text', '2nd Café')]
    expect(keysFor(columns)).toEqual({ dueDate: 'a', dueDate2: 'b', column3: 'c', name2: 'd', constructor2: 'e', ndCafe: 'f' })
    expect(keysFor([column('a', 'date', 'Renamed'), column('n', 'date', 'When')], { when: 'a', gone: 'x' })).toEqual({ when: 'a', gone: 'x', when2: 'n' })
  })
})

describe('the compiler and its guard', () => {
  const source = `
    export default function run() {
      const out: unknown[] = []
      const obj = () => ({ a: 1 })
      const curried = (a: number) => (b: number) => a + b
      const seq = (x: number) => (x++, x)
      function defaults(a = () => 2, b = a()) { return b }
      class C { v = 0; static s = 0; static { for (;;) { C.s++; break } } get g() { return this.v } m() { while (this.v < 3) this.v++; return this.g } }
      function* gen() { for (let i = 0; i < 3; i++) yield i }
      let n = 0
      do n++; while (n < 5)
      for (;n < 10;) if (n % 2) n += 3; else n++
      for (const k in { x: 1 }) out.push(k)
      for (const v of [1]) for (let i = 0; i < 2; i++) out.push(v + i)
      label: for (;;) break label
      const inline = () => { for (let i = 0; i < 2; i++) ; return 'ok' }
      const o = { f(x?: number) { return x ?? 'none' } }
      const a = [1, 2].map((x) => x * 2).filter(x => x > 2 ? true : false)
      out.push(obj(), curried(1)(2), seq(1), defaults(), new C().m(), C.s, [...gen()], n, inline(), o.f(), o?.f(5), a)
      return out
    }`
  const run = (js: string, tick: () => void) => {
    const exports: { default?: () => unknown } = {}
    new Function('require', 'exports', '__tick', js)(() => ({}), exports, tick)
    return exports.default!()
  }
  it('does not change what guarded code does', async () => {
    const { js } = await compilePage(source)
    let ticks = 0
    expect(run(js, () => ticks++)).toEqual(['x', 1, 2, { a: 1 }, 3, 2, 2, 3, 1, [0, 1, 2], 12, 'ok', 'none', 5, [4]])
    expect(ticks).toBeGreaterThan(30)
  })
  it('stops a loop, also one that catches', async () => {
    for (const body of ['while (true) {}', 'for (;;) x++', 'while (true) { try { for (;;) {} } catch {} }', 'const f = (): number => { try { for (;;) {} } catch { return 1 } }; for (;;) f()']) {
      const { js } = await compilePage(`export default function f() { let x = 0; ${body} }`)
      const told: string[] = []
      let time = 0
      const tick = makeTick((t) => told.push(t), () => (time += 100), () => {})
      expect(() => run(js, tick)).toThrow(NEVER_ENDS)
      expect(told).toEqual([NEVER_ENDS])
    }
  })
  it('lets code run that pauses', () => {
    let time = 0
    const later: (() => void)[] = []
    const tick = makeTick(() => {}, () => (time += 1000), (then) => later.push(then))
    for (let i = 0; i < 20; i++) {
      tick()
      later.shift()?.()
    }
  })
  it('makes one stylesheet of the theme, the pieces and the page', async () => {
    const { css } = await compilePage('export default () => <p className="mt-[37px] bg-tag-2 md:text-soft">x</p>')
    expect(css).toContain('37px')
    for (const word of ['.bg-tag-2', '.glass', '.bg-todo', 'data-look']) expect(css).toContain(word)
  })
  it('says which line is wrong', async () => {
    await expect(compilePage('export default () => {\n  const a =\n  return <p>\n}')).rejects.toThrow(/^Line \d+: /)
    await expect(compilePage('const a = 1\nconst a = 2')).rejects.toThrow(/^Line 2: /)
    await expect(compilePage('const __tick = 1')).rejects.toThrow('taken')
  })
})

const stages = { options: [{ id: 'o', name: 'One', color: 0 }] }
const types = { options: [{ id: 'lesson', name: 'Lesson', color: 0, inside: 'course' }, { id: 'course', name: 'Course', color: 1 }] }
const settings: Record<string, unknown> = { tag: stages, tags: stages, level: types, money: { currency: 'EUR' }, number: { prefix: '', suffix: '' } }

describe('made-up values', () => {
  it('fit their own column type', () => {
    for (const type of columnTypes) {
      const s = settings[type.id] ?? {}
      for (let n = 0; n < 6; n++) expect(type.value(s as never).safeParse(type.sample(s as never, n)).success, `${type.id} ${n}`).toBe(true)
    }
    expect(findColumnType('tag')!.sample({ options: [] } as never, 0)).toBeNull()
  })
  it('make items with empty cells and a parent that fits', () => {
    const columns = columnTypes.map((t, i) => column(t.id, t.id, t.name, settings[t.id] ?? {}))
    const items = madeUp(columns)
    expect(items).toHaveLength(6)
    expect(items.some((i) => Object.keys(i.values).length < columns.length)).toBe(true)
    const level = items.map((i) => i.values.level as { type: string; parent?: string })
    for (const v of level.filter((v) => v.type === 'lesson')) expect(level[Number(v.parent!.split('-')[1])]!.type).toBe('course')
  })
})

const app = (over: object = {}) => ({ format: 2, name: 'Trip', keys: { cost: 'c' }, screens: [{ id: 's', name: 'Main', about: 'The days', code: 'export default () => null' }], ...over })
const cost = column('c', 'money', 'Cost')

describe('apps made of pages', () => {
  it('are checked against the board', () => {
    expect(checkApp(app(), [cost])).toEqual({ app: app(), errors: [] })
    expect(checkApp(app(), []).errors.join()).toContain('there is no column')
    for (const key of ['id', 'name', 'constructor', 'toString', 'Cost', 'a b']) expect(checkApp(app({ keys: { [key]: 'c' } }), [cost]).app, key).toBeUndefined()
    const screen = app().screens[0]!
    expect(checkApp(app({ screens: [screen, screen] }), [cost]).errors.join()).toContain('same id')
    expect(checkApp(app({ screens: [] }), [cost]).app).toBeUndefined()
    expect(checkApp(app({ screens: [{ ...screen, code: 'x'.repeat(60_000) }, { ...screen, id: 't', code: 'x'.repeat(60_000) }] }), [cost]).app).toBeUndefined()
    expect(checkApp(app({ format: 3 }), [cost]).app).toBeUndefined()
    expect(checkApp(app({ extra: 1 }), [cost]).app).toBeUndefined()
  })
})

describe('what a page may say', () => {
  const ok = (m: unknown) => fromPage.safeParse(m).success
  it('takes its own messages and a custom screen\'s', () => {
    for (const m of [{ do: 'error', text: 'x' }, { do: 'warn', text: 'x' }, { do: 'save', key: 'tab', value: [1] }, { do: 'screen', screen: 's' }, { do: 'openTrash' }, { do: 'add', name: 'x' }, { do: 'pong' }]) expect(ok(m), m.do).toBe(true)
  })
  it('refuses the rest', () => {
    for (const m of [{ do: 'error', text: 'x'.repeat(501) }, { do: 'save', key: 'k'.repeat(41), value: 1 }, { do: 'save', key: 'k', value: 'x'.repeat(11_000) }, { do: 'openTrash', now: true }, { do: 'purge' }, { do: 'screen' }]) expect(ok(m), m.do).toBe(false)
  })
  it('keeps what a page saves within its size', () => {
    const big = 'x'.repeat(SAVED_SIZE - 100)
    const saved = withSaved({}, 'a', big)
    expect(withSaved(saved, 'b', 'y'.repeat(200))).toBe(saved)
    expect(withSaved(saved, 'b', 1)).toEqual({ a: big, b: 1 })
  })
})

it('allows the one inline script of a page by its own hash, in the window too', () => {
  const page = readFileSync('public/page.html', 'utf8')
  const hash = `'sha256-${createHash('sha256').update(/<script>([^<]*)<\/script>/.exec(page)![1]!).digest('base64')}'`
  expect(page.match(/'sha256-[^']*'/g)).toEqual([hash])
  expect(readFileSync('src/desktop/main.ts', 'utf8')).toContain(hash)
})
