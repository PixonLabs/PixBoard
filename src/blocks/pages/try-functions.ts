// The check without AI for an app's functions: its own examples, then made-up items, none, and many. Real items never go in.
import { convertAmount, type PerDollar } from '../../shared/convert'
import { EXAMPLE_TODAY, type AppFunction, type ReactApp } from '../../shared/mini-app'
import type { BoardData, Column, Item } from '../../shared/types'
import { family } from '../columns/family'
import { currencies } from '../columns/registry'
import type { Change } from '../views/contract'
import { openFunctions, runFunction, usesRates, valuesOf, type Functions, type Sources } from './functions'
import { locked } from './send'
import { madeUp } from './try-page'

type Loose = Record<string, unknown>
const MANY = 1000
/** Made-up rates that never change, so a check gives the same each time. */
const EXAMPLE_PER = Object.fromEntries(currencies().map((c) => [c, c === 'USD' ? 1 : 2]))
/** Other rates, where every pair differs: a result that moves with them depends on the day. */
const OTHER_PER = Object.fromEntries(currencies().map((c, i) => [c, c === 'USD' ? 1 : 3 + i]))
/** Money no column is likely to be in, for made-up items. */
const FOREIGN = ['NOK', 'SEK', 'DKK', 'CHF', 'PLN', 'CZK', 'HUF']
export type Example = AppFunction['examples'][number]

/** An example the code does not agree with: which one, and what the code gave, in the shape of its "gives". */
export interface Doubt {
  name: string
  at: number
  got: unknown
}

const isObject = (x: unknown): x is Loose => typeof x === 'object' && x !== null && !Array.isArray(x)
const empty = (x: unknown) => x === undefined || x === null || x === '' || x === false || (Array.isArray(x) && !x.length)

/** Numbers and money within half a cent, and every kind of empty the same. */
export function same(want: unknown, got: unknown): boolean {
  if (empty(want) || empty(got)) return empty(want) && empty(got)
  if (typeof want === 'number' && isObject(got) && 'amount' in got) return same(want, got.amount)
  if (typeof want === 'number' && typeof got === 'number') return Math.abs(want - got) <= 0.005
  if (Array.isArray(want)) return Array.isArray(got) && want.length === got.length && want.every((w, i) => same(w, got[i]))
  if (isObject(want)) return isObject(got) && [...new Set([...Object.keys(want), ...Object.keys(got)])].every((k) => same(want[k], got[k]))
  return want === got
}

/** An example's items as a board would hold them. Their values are by column key, as the builder stored them. */
export function exampleBoard(app: ReactApp, columns: Column[], example: Example): Pick<BoardData, 'columns' | 'items'> & { before?: Item } {
  const item = (values: Loose, i: number): Item => ({
    id: `example-${i}`,
    groupId: 'g',
    name: String(values.name ?? `Example ${i + 1}`),
    notes: '',
    position: `a${i}`,
    values: Object.fromEntries(Object.entries(values).flatMap(([key, v]) => (Object.hasOwn(app.keys, key) && v !== null ? [[app.keys[key]!, v]] : []))),
  })
  const items = example.items.map(item)
  // A thing inside another names it.
  const level = columns.find((c) => c.type === 'level')
  if (level) {
    for (const i of items) {
      const value = i.values[level.id] as { type: string; parent?: string } | undefined
      const parent = value?.parent && items.find((x) => x.name === value.parent)
      if (value && parent) i.values[level.id] = { ...value, parent: parent.id }
    }
  }
  const before = example.was && item({ ...example.items[0], ...example.was }, 0)
  return { columns, items, before }
}

/** The items after the changes, as much as comparing needs. */
function applied(data: Pick<BoardData, 'columns' | 'items'>, changes: Change[]): Item[] {
  let items = data.items
  for (const c of changes) {
    if (c.do === 'add') items = [...items, { id: `added-${items.length}`, groupId: 'g', name: c.name, notes: '', position: 'z', values: c.values }]
    else if (c.do === 'trash') {
      const gone = items.filter((i) => i.id === c.item)
      const inside = family(data.columns, items)
      const all = new Set(gone.flatMap((i) => [i, ...(inside?.inside(i) ?? [])]))
      items = items.filter((i) => !all.has(i))
    } else {
      items = items.map((i) => (i.id !== c.item ? i : c.do === 'rename' ? { ...i, name: c.name } : { ...i, values: { ...i.values, [c.column]: c.value } }))
    }
  }
  return items
}

/** What the named items have after an action or a rule, in the shape of the example's "gives". */
function after(app: ReactApp, data: Pick<BoardData, 'columns' | 'items'>, wanted: Loose, changes: Change[]): { got: Loose; right: boolean } {
  const items = applied(data, changes)
  let right = Object.keys(wanted).length > 0 || !changes.length
  const got: Loose = {}
  for (const [name, want] of Object.entries(wanted)) {
    const id = data.items.find((i) => i.name === name)?.id
    const item = items.find((i) => (id ? i.id === id : i.name === name))
    if (!item || !isObject(want)) {
      got[name] = item ? {} : null
      if (Boolean(item) !== isObject(want)) right = false
      continue
    }
    const values: Loose = {}
    for (const [key, value] of Object.entries(want)) {
      values[key] = key === 'name' ? item.name : (item.values[app.keys[key]!] ?? null)
      if (!same(value, values[key])) right = false
    }
    got[name] = values
  }
  // Nothing was expected to change and something did: say what.
  if (!right && !Object.keys(wanted).length) {
    for (const i of items) if (!data.items.includes(i)) got[i.name] = Object.fromEntries(Object.entries(app.keys).flatMap(([key, column]) => (i.values[column] === undefined ? [] : [[key, i.values[column]]])))
    for (const i of data.items) if (!items.some((x) => x.id === i.id)) got[i.name] = null
  }
  return { got, right }
}

const money = (x: unknown): x is { amount: number; currency: string } => isObject(x) && typeof x.amount === 'number' && typeof x.currency === 'string'

/** One money result of items all in `foreign`, run with: a) base rates, b) the foreign rate doubled, c) the amounts doubled, d) every rate but the dollar's and the foreign one doubled, e) both c and d. */
export function wrongMoney(foreign: string, a: unknown, b: unknown, c: unknown, d: unknown, e: unknown): 'labelled' | 'target' | undefined {
  if (!money(a) || a.currency === foreign) return
  if (same(a, b) && !same(a, c)) return 'labelled'
  // Only what comes from the amounts: a fixed fee in another currency may move with its rate.
  if (a.currency === 'USD' && money(c) && money(d) && money(e) && !same({ ...a, amount: c.amount - a.amount }, { ...a, amount: e.amount - d.amount })) return 'target'
}

/** Whether a result is only a money column in its own currency, which the column shows by itself: each item's amount, or their total. In every run. */
export function onlyConverts(total: boolean, column: Column, runs: { items: Item[]; per: PerDollar; got: unknown }[]): boolean {
  const { currency } = column.settings as { currency: string }
  let some = false
  return (
    runs.every(({ items, per, got }) => {
      const each = items.map((i) => {
        const cell = i.values[column.id]
        return money(cell) ? convertAmount(cell.amount, cell.currency, currency, per) : null
      })
      const found = each.filter((n) => n !== null)
      some ||= found.length > 0
      if (total) return money(got) && same({ amount: found.reduce((a, b) => a + b, 0), currency }, got)
      return items.every((item, n) => same(each[n] === null ? null : { amount: each[n], currency }, (got as Record<string, unknown>)[item.id]))
    }) && some
  )
}

const about = (f: AppFunction) => ({ ...f, title: f.name })
/** The app with one function only, so another's mistake is not counted against it. */
const only = (app: ReactApp, f: AppFunction): ReactApp => ({ ...app, functions: { code: app.functions!.code, list: [about(f)] } })

/** What one function gives for one example. */
export async function tryExample(fns: Functions, app: ReactApp, js: string, columns: Column[], f: AppFunction, example: Example, sources: Sources, per = EXAMPLE_PER): Promise<{ got: unknown; right: boolean }> {
  const { before, ...data } = exampleBoard(app, columns, example)
  if (f.kind === 'value' || f.kind === 'total') {
    const made = await valuesOf(fns, only(app, f), js, data, EXAMPLE_TODAY, sources, per)
    if (made.problems.length) throw new Error(made.problems[0])
    const got = (f.kind === 'total' ? made.totals[f.name] : made.values[f.name]?.[data.items[0]!.id]) ?? null
    return { got, right: same(example.gives, got) }
  }
  const rule = f.kind === 'rule'
  const changes = await runFunction(fns, app, js, data, f, { today: EXAMPLE_TODAY, sources, per, ...(rule && { item: data.items[0]!.id, before: before ?? (f.on?.includes('add') ? null : data.items[0]!) }) })
  return after(app, data, isObject(example.gives) ? example.gives : {}, changes)
}


export interface Tried {
  /** What is wrong with the functions, to send back. */
  problems: string[]
  /** Examples the code does not agree with. */
  doubts: Doubt[]
  /** Examples whose result depends on the day's rates: no example can be right about them. */
  bound?: { name: string; at: number }[]
  /** Functions that only do what a money column's conversion does. */
  repeats?: { name: string; column: string }[]
}

export async function tryFunctions(code: string, app: ReactApp, columns: Column[], sources: Sources = {}): Promise<Tried> {
  if (!locked()) return { problems: ['Functions run only in the installed PixBoard apps'], doubts: [] }
  let js: string
  try {
    js = (await import('./compile')).compileFunctions(code)
  } catch (error) {
    return { problems: [(error as Error).message], doubts: [] }
  }
  const list = app.functions!.list
  const made = { ...app, functions: { code, list } }
  const problems = new Set<string>()
  const doubts: Doubt[] = []
  const bound: NonNullable<Tried['bound']> = []
  const repeats: NonNullable<Tried['repeats']> = []
  const fns = openFunctions()
  const tried = async (what: string, run: () => Promise<void>) => {
    try {
      await run()
    } catch (error) {
      problems.add(`${what}: ${(error as Error).message}`)
    }
  }
  try {
    const items = madeUp(columns)
    const worked = async (what: string, list: Item[], per = EXAMPLE_PER) => {
      const out = await valuesOf(fns, made, js, { columns, items: list }, EXAMPLE_TODAY, sources, per)
      out.problems.forEach((p) => problems.add(`${what}: ${p}`))
      return out
    }
    await tried('Values and totals', async () => {
      const first = await worked('With made-up items', items)
      if (!same(first.values, (await worked('With made-up items', items)).values) || !same(first.totals, (await worked('With made-up items', items)).totals)) problems.add('The same board must give the same result, and it did not')
      await worked('With no items', [])
      const many = Array.from({ length: MANY }, (_, i) => ({ ...items[i % items.length]!, id: `many-${i}` }))
      await worked(`With ${MANY} items${usesRates(code) ? ' and no exchange rates yet' : ''}`, many, {})
    })
    for (const f of list) {
      if (f.kind === 'action') {
        await tried(f.name, async () => void (await runFunction(fns, made, js, { columns, items }, f, { sources })))
        await tried(`${f.name}, with no items`, async () => void (await runFunction(fns, made, js, { columns, items: [] }, f, { sources })))
      }
      if (f.kind === 'rule') {
        const item = items[0]!
        if (f.on?.includes('add')) await tried(`${f.name}, for a new item`, async () => void (await runFunction(fns, made, js, { columns, items }, f, { sources, item: item.id, before: null })))
        if (f.on?.some((w) => w !== 'add')) await tried(`${f.name}, after a change`, async () => void (await runFunction(fns, made, js, { columns, items }, f, { sources, item: item.id, before: { ...items[1]!, id: item.id } })))
      }
    }
    // A wrong conversion is found here: nobody can tell it from the examples.
    const priced = columns.filter((c) => c.type === 'money')
    if (priced.length && !problems.size) {
      const own = priced.map((c) => (c.settings as { currency?: string }).currency)
      const foreign = FOREIGN.find((c) => !own.includes(c))!
      const inForeign = (times: number) =>
        items.map((item) => ({ ...item, values: { ...item.values, ...Object.fromEntries(priced.flatMap(({ id }) => (money(item.values[id]) ? [[id, { amount: item.values[id].amount * times, currency: foreign }]] : []))) } }))
      const base = inForeign(1)
      const others = Object.fromEntries(Object.entries(EXAMPLE_PER).map(([c, n]) => [c, c === 'USD' || c === foreign ? n : n * 2]))
      const runs = [
        { items: base, per: EXAMPLE_PER },
        { items: base, per: { ...EXAMPLE_PER, [foreign]: EXAMPLE_PER[foreign]! * 2 } },
        { items: inForeign(2), per: EXAMPLE_PER },
        { items: base, per: others },
        { items: inForeign(2), per: others },
      ]
      const key = Object.keys(app.keys).find((k) => app.keys[k] === priced[0]!.id) ?? 'price'
      const judge = (name: string, [a, b, c, d, e]: unknown[]) => {
        const wrong = wrongMoney(foreign, a, b, c, d, e)
        if (!wrong) return
        const { currency } = a as { currency: string }
        const what = wrong === 'labelled' ? `an amount in another currency is called ${currency} without converting it` : `the result says ${currency} but was converted to another currency`
        problems.add(`${name}: ${what}. convert(item.${key}, '${currency}') reads the item's own currency by itself, and its target must be the currency in the result`)
      }
      const worth = list.filter((f) => (f.kind === 'value' || f.kind === 'total') && f.gives === 'money')
      if (worth.length) {
        await tried('Values and totals', async () => {
          const out = []
          for (const run of runs) out.push(await worked('With made-up prices', run.items, run.per))
          for (const f of worth) {
            const total = f.kind === 'total'
            const got = out.map((o) => (total ? o.totals[f.name] : (o.values[f.name] ?? {})))
            if (total) judge(f.name, got)
            else for (const { id } of base) judge(f.name, got.map((values) => (values as Loose)[id]))
            const column = priced.find((c) => onlyConverts(total, c, runs.map((run, i) => ({ ...run, got: got[i] }))))
            if (column) repeats.push({ name: f.name, column: column.id })
          }
        })
      }
      const setsMoney = (f: AppFunction) => (f.kind === 'action' || f.kind === 'rule') && f.changes?.some((w) => w === 'add' || priced.some((c) => c.id === app.keys[w]))
      for (const f of list.filter(setsMoney)) {
        await tried(f.name, async () => {
          const out: Map<string, unknown>[] = []
          for (const run of runs) {
            const item = run.items[0]!
            const rule = f.kind === 'rule' && { item: item.id, before: f.on?.includes('add') ? null : { ...run.items[1]!, id: item.id } }
            const changes = await runFunction(fns, made, js, { columns, items: run.items }, f, { sources, today: EXAMPLE_TODAY, per: run.per, ...rule })
            out.push(new Map(changes.flatMap((c, n): [string, unknown][] => (c.do === 'set' ? [[`${c.item} ${c.column}`, c.value]] : c.do === 'add' ? Object.entries(c.values).map(([column, v]) => [`${n} ${column}`, v]) : []))))
          }
          for (const place of out[0]!.keys()) judge(f.name, out.map((o) => o.get(place)))
        })
      }
    }
    // A function that fails on made-up items says so there: its examples would only say it again.
    if (!problems.size) {
      for (const f of list) {
        for (const [at, example] of f.examples.entries()) {
          await tried(`${f.name}, example ${at + 1}`, async () => {
            const { got, right } = await tryExample(fns, made, js, columns, f, example, sources)
            if (right) return
            const again = await tryExample(fns, made, js, columns, f, example, sources, OTHER_PER)
            if (same(got, again.got)) doubts.push({ name: f.name, at, got })
            else bound.push({ name: f.name, at })
          })
        }
      }
    }
  } finally {
    fns.close()
  }
  return { problems: [...problems].slice(0, 5), doubts, bound, repeats }
}
