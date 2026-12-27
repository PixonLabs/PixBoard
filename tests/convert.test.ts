import { describe, expect, it } from 'vitest'
import { compilePage } from '../src/blocks/pages/compile'
import { toPages } from '../src/blocks/pages/convert'
import { checkApp } from '../src/blocks/parts/check'
import { miniApp, reactApp, type MiniApp } from '../src/shared/mini-app'
import type { Column } from '../src/shared/types'

const column = (id: string, type: string, name: string, settings: unknown = {}): Column => ({ id, type, name, settings, position: 'a0' })
const options = [{ id: 'todo1', name: 'To buy', color: 0 }, { id: 'got', name: 'Got', color: 3 }]
const columns = [
  column('s', 'tag', 'Stage', { options }),
  column('p', 'money', 'Price', { currency: 'EUR' }),
  column('q', 'number', 'Qty'),
  column('d', 'date', 'Due'),
  column('st', 'status', 'State'),
  column('ok', 'checkbox', 'Ok'),
  column('l', 'level', 'Kind', { options: [{ id: 'task', name: 'Task', color: 0 }] }),
  column('he', 'text', 'עלות'),
]

const app = (parts: object[], screens?: MiniApp['screens'], name = 'Shop') => {
  const inRows = new Set(parts.flatMap((p) => (p as { parts?: string[] }).parts ?? []))
  return miniApp.parse({ format: 1, name, screens: screens ?? [{ id: 'main', name: 'Main', parts: parts.map((p) => (p as { id: string }).id).filter((id) => !inRows.has(id)) }], parts })
}

/** Converts, checks the result and that every page compiles. */
async function convert(input: MiniApp, on = columns) {
  const made = toPages(input, on)
  expect(reactApp.parse(made.app)).toEqual(made.app)
  expect(checkApp(made.app, on).errors).toEqual([])
  for (const tsx of [...made.app.screens.flatMap((s) => s.code ?? []), ...Object.values(made.now)]) await compilePage(tsx)
  return made
}

interface El {
  type: unknown
  props: Record<string, any>
}

/** Runs a page with a stand-in React and kit, and lists every element it draws. */
async function draw(tsx: string) {
  const { js } = await compilePage(tsx)
  const called: unknown[][] = []
  const does = (name: string) => (...args: unknown[]) => called.push([name, ...args])
  const board = { items: [{ id: '1', stage: { id: 'got' }, state: 'todo' }, { id: '2', stage: null, state: 'done' }], add: does('add'), remove: does('remove'), screen: does('screen'), openTrash: does('openTrash') }
  const jsx = (type: unknown, props: object) => ({ type, props })
  const kit = new Proxy({ useBoard: () => board, useView: () => 'VIEW' } as Record<string, unknown>, { get: (t, name: string) => t[name] ?? name })
  const modules: Record<string, unknown> = { 'react/jsx-runtime': { jsx, jsxs: jsx, Fragment: 'Fragment' }, pixboard: kit, react: { useState: () => [undefined, () => {}] } }
  const exports: { default?: () => unknown } = {}
  new Function('require', 'exports', '__tick', js)((name: string) => modules[name], exports, () => {})
  const found: El[] = []
  const walk = (node: unknown): void => {
    if (Array.isArray(node)) return node.forEach(walk)
    if (!node || typeof node !== 'object') return
    const el = node as El
    if (typeof el.type === 'function') return walk((el.type as (p: object) => unknown)(el.props))
    found.push(el)
    walk(el.props.children)
  }
  walk(exports.default!())
  return { found, called, one: (type: string) => found.find((e) => e.type === type)!.props }
}

const everything = [
  { id: 'title', type: 'text', text: 'My list' },
  { id: 'note', type: 'text', text: 'Buy early', style: 'note' },
  { id: 'search', type: 'search' },
  { id: 'filters', type: 'filters', columns: ['s', 'st'] },
  { id: 'sh', type: 'show-hide', for: 'lanes' },
  { id: 'sw', type: 'switcher', for: 'lanes', choices: ['s', 'st'] },
  { id: 'row', type: 'row', parts: ['n', 'prog'] },
  { id: 'n', type: 'number', label: 'Total', measure: 'sum', column: 'p', times: 'q' },
  { id: 'prog', type: 'progress' },
  { id: 'lanes', type: 'cards', groupBy: 's', fields: ['p', 'd'], drag: true, children: true, only: 'task', total: { measure: 'sum', column: 'p' } },
  { id: 'rows', type: 'list', groupBy: 'st', fields: ['he'] },
  { id: 'table', type: 'table', columns: ['s', 'p'] },
  { id: 'cal', type: 'calendar', date: 'd', colorBy: 's' },
  { id: 'chart', type: 'chart', kind: 'ring', groupBy: 's', measure: 'count' },
  { id: 'add', type: 'add', label: 'New thing', values: { s: 'got', p: { amount: 2, currency: 'EUR' } } },
  { id: 'b1', type: 'button', label: 'Quick', action: { do: 'add', values: { ok: false } } },
  { id: 'b2', type: 'button', label: 'Bin', action: { do: 'trash' } },
  { id: 'b3', type: 'button', label: 'Clear got', action: { do: 'trashAll', column: 's', value: 'got' } },
  { id: 'b4', type: 'button', label: 'Clear todo', action: { do: 'trashAll', column: 'st', value: 'todo' } },
]

describe('a mini app turned into pages', () => {
  it('draws every part with the pieces', async () => {
    const { app: made, now } = await convert(app(everything))
    expect(now).toEqual({})
    expect(made.keys).toMatchObject({ stage: 's', price: 'p', column8: 'he' })
    const code = made.screens[0]!.code!
    expect(code).toContain("import { useState } from 'react'")
    expect(code).toContain('export default function MainPage()')
    expect(code).toContain('<Cards id="lanes" groupBy="stage" fields={[\'price\', \'due\']} drag nested total={{ measure: \'sum\', column: \'price\' }} only="task" view={view} />')
    const page = await draw(code)
    expect(page.one('h2').children).toBe('My list')
    expect(page.one('p')).toMatchObject({ children: 'Buy early', className: 'text-soft' })
    expect(page.one('Search')).toEqual({ view: 'VIEW' })
    expect(page.one('Filters')).toEqual({ view: 'VIEW', columns: ['stage', 'state'] })
    expect(page.one('ShowHide')).toEqual({ view: 'VIEW', for: 'lanes', groupBy: 'stage', fields: ['price', 'due'], only: 'task' })
    expect(page.one('GroupBy')).toEqual({ view: 'VIEW', for: 'lanes', choices: ['stage', 'state'], now: 'stage' })
    expect(page.one('Stat')).toEqual({ label: 'Total', measure: 'sum', column: 'price', times: 'qty', view: 'VIEW' })
    expect(page.one('Progress')).toEqual({ view: 'VIEW' })
    expect(page.one('List')).toEqual({ id: 'rows', groupBy: 'state', fields: ['column8'], view: 'VIEW' })
    expect(page.one('Table')).toEqual({ columns: ['stage', 'price'], view: 'VIEW' })
    expect(page.one('Calendar')).toEqual({ date: 'due', colorBy: 'stage', view: 'VIEW' })
    expect(page.one('Chart')).toEqual({ kind: 'ring', groupBy: 'stage', measure: 'count', view: 'VIEW' })
    expect(page.one('AddItem')).toEqual({ label: 'New thing', values: { stage: 'got', price: { amount: 2, currency: 'EUR' } } })
    expect(page.found.some((e) => e.props.className === 'flex flex-wrap items-stretch gap-3')).toBe(true)
    for (const e of page.found.filter((e) => e.type === 'Button')) e.props.onClick()
    expect(page.called).toEqual([['openTrash'], ['remove', ['1']], ['remove', ['1']]])
    const about = made.screens[0]!.about
    expect(about).toContain('Cards in lanes by Stage, showing Price and Due. Items can be dragged between lanes.')
    expect(about).toContain('A search field')
    expect(about).toContain('A button "Clear got" that moves every item whose Stage is Got to the trash.')
  })

  it('takes only what a plain page needs', async () => {
    const { app: made } = await convert(app([{ id: 'c', type: 'list' }]))
    expect(made.screens[0]!.code).toBe(`import { List } from 'pixboard'

export default function MainPage() {
  return (
    <div className="flex min-w-0 flex-col gap-4">
      <List />
    </div>
  )
}
`)
  })

  it('goes between two screens', async () => {
    const screens = [{ id: 'a b', name: 'Cards', parts: ['go'] }, { id: 'יום', name: '2 ימים', parts: ['back'] }]
    const { app: made } = await convert(app([{ id: 'go', type: 'button', label: 'Next', action: { do: 'screen', screen: 'יום' } }, { id: 'back', type: 'button', label: 'Back', action: { do: 'screen', screen: 'a b' } }], screens))
    expect(made.screens.map((s) => s.id)).toEqual(['a b', 'יום'])
    expect(made.screens[0]!.about).toBe('A button "Next" that opens the screen "2 ימים".')
    const page = await draw(made.screens[0]!.code!)
    page.one('Button').onClick()
    expect(page.called).toEqual([['screen', 'יום']])
    expect(made.screens[1]!.code).toContain('function Page()')
  })

  it('keeps hostile text as text', async () => {
    const hostile = ['</h2>{alert(1)}', '"} onClick={alert(1)} x={"', "a */ b /* c", '${x} `y`', 'שלום עולם', 'one\ntwo\u2028three\u2029four', 'a &amp; b', 'back\\slash "q"', '__tick()', '<script>x</script>', 'x // y']
    for (const s of hostile) {
      const made = await convert(
        app([
          { id: 't', type: 'text', text: s },
          { id: 'n', type: 'number', label: s, measure: 'count' },
          { id: 'a', type: 'add', label: s, values: { he: s } },
          { id: 'b', type: 'button', label: s, action: { do: 'add', values: { he: s } } },
          { id: 'o', type: 'button', label: s, action: { do: 'trash' } },
        ], undefined, s),
        [...columns.slice(0, -1), column('he', 'text', s)],
      )
      const page = await draw(made.app.screens[0]!.code!)
      expect(page.one('h2')).toEqual({ dir: 'auto', className: 'text-[22px] font-bold', children: s })
      expect(page.one('Stat')).toEqual({ label: s.trim(), measure: 'count' })
      const key = Object.entries(made.app.keys).find(([, id]) => id === 'he')![0]
      expect(page.one('AddItem')).toEqual({ label: s.trim(), values: { [key]: s } })
      const buttons = page.found.filter((e) => e.type === 'Button')
      expect(buttons[0]!.props.children[1]).toBe(s.trim())
      expect(buttons[1]!.props.children).toBe(s.trim())
      expect(Object.keys(buttons[1]!.props).sort()).toEqual(['children', 'className', 'onClick'])
    }
  })

  it('leaves out what lost its column', async () => {
    const parts = [
      { id: 'c', type: 'cards', groupBy: 'gone' },
      { id: 'sw', type: 'switcher', for: 'c', choices: ['s', 'st'] },
      { id: 'sh', type: 'show-hide', for: 'c' },
      { id: 'f', type: 'filters', columns: ['gone'] },
      { id: 'n', type: 'number', label: 'x', measure: 'sum', column: 'gone' },
      { id: 'cal', type: 'calendar', date: 'gone' },
      { id: 'ch', type: 'chart', kind: 'bar', groupBy: 'gone', measure: 'count' },
      { id: 'b', type: 'button', label: 'x', action: { do: 'trashAll', column: 'gone', value: true } },
      { id: 'row', type: 'row', parts: ['r'] },
      { id: 'r', type: 'list', groupBy: 'gone' },
      { id: 'l', type: 'list', fields: ['gone', 'p'] },
      { id: 'a', type: 'add', values: { gone: 'x' } },
    ]
    const { app: made } = await convert(app(parts))
    expect(made.screens[0]!.code).toContain("      <List fields={['price']} />\n      <AddItem />\n    </div>")
    expect(made.screens[0]!.code).not.toContain('useView')
  })

  it('cuts a long about without breaking a letter', async () => {
    const parts = Array.from({ length: 5 }, (_, i) => ({ id: `t${i}`, type: 'text', text: `x${'😀'.repeat(240)}` }))
    const { app: made } = await convert(app(parts))
    const { about } = made.screens[0]!
    expect(about.length).toBeGreaterThan(1400)
    expect(about.length).toBeLessThanOrEqual(1500)
    expect(about).not.toMatch(/[\ud800-\udfff](?![\udc00-\udfff])(?<![\ud800-\udbff][\udc00-\udfff])/)
  })

  it('hands an old HTML page to the AI', async () => {
    const screens = [{ id: 'main', name: 'Main', parts: ['h', 's'] }, { id: 'new', name: 'New', parts: ['e'] }]
    const { app: made, now } = await convert(app([{ id: 'h', type: 'html', about: 'A game of the items', code: '<script>/* hi */ pixboard.add("x")</script>' }, { id: 's', type: 'search' }, { id: 'e', type: 'html', about: 'Not written yet' }], screens))
    expect(made.screens[0]).toEqual({ id: 'main', name: 'Main', about: 'A game of the items A search field that narrows the items on this screen.' })
    expect(made.screens[1]).toEqual({ id: 'new', name: 'New', about: 'Not written yet' })
    expect(Object.keys(now)).toEqual(['main'])
    expect(now.main).toContain('<Search view={view} />')
    expect(now.main).toContain('<script>/* hi *\\/ pixboard.add("x")</script>\n*/')
  })
})
