import type { Measure } from '../../shared/mini-app'
import type { Column, Item } from '../../shared/types'
import { cellText } from '../columns/registry'

export interface Lane {
  id: string
  name: string
  /** A tag color number, or a progress name. */
  color: number | 'todo' | 'doing' | 'stuck' | 'done'
  items: Item[]
  /** What an item added or dropped here gets. Missing when a lane takes none. */
  set?: unknown
}

interface Option {
  id: string
  name: string
  color: number
}

/** A day as YYYY-MM-DD in this person's time zone, some days from now. */
export function day(from: Date, plus = 0): string {
  const d = new Date(from.getFullYear(), from.getMonth(), from.getDate() + plus)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

/** The lanes a column makes, in order, with the items in each. */
export function lanes(column: Column, items: Item[], today = new Date()): Lane[] {
  const of = (i: Item) => i.values[column.id]
  const lane = (id: string, name: string, color: Lane['color'], has: (v: unknown) => boolean, set?: unknown): Lane => ({ id, name, color, set, items: items.filter((i) => has(of(i))) })
  if (column.type === 'tag') {
    const options = (column.settings as { options: Option[] }).options
    const list = options.map((o) => lane(o.id, o.name, o.color, (v) => v === o.id, o.id))
    const none = lane('', `No ${column.name.toLowerCase()}`, 'todo', (v) => !options.some((o) => o.id === v), null)
    return none.items.length ? [...list, none] : list
  }
  if (column.type === 'status') {
    return (['todo', 'doing', 'stuck', 'done'] as const).map((s) => lane(s, cellText(column, s), s, (v) => (v ?? 'todo') === s, s))
  }
  if (column.type === 'checkbox') {
    return [lane('open', 'To do', 'todo', (v) => v !== true, false), lane('done', 'Done', 'done', (v) => v === true, true)]
  }
  const now = day(today)
  const week = day(today, 7)
  const date = (v: unknown) => v as string | undefined
  return [
    lane('overdue', 'Overdue', 'stuck', (v) => !!date(v) && date(v)! < now),
    lane('week', 'Next 7 days', 'doing', (v) => !!date(v) && date(v)! >= now && date(v)! <= week, week),
    lane('later', 'Later', 'todo', (v) => !!date(v) && date(v)! > week),
    lane('none', 'No date', 'todo', (v) => !date(v), null),
  ]
}

export const plain = (n: number) => n.toLocaleString('en-US', { maximumFractionDigits: 2 })

/** The number about some items, one for each currency ('' when it is not money). */
export function figures(items: Item[], how: Measure, column?: Column, times?: Column): [currency: string, n: number][] {
  if (how === 'count' || !column) return [['', items.length]]
  const groups = new Map<string, number[]>()
  for (const item of items) {
    const value = item.values[column.id] as number | { amount: number; currency: string } | undefined
    if (value === undefined || value === null) continue
    const factor = times ? Number(item.values[times.id] ?? 1) : 1
    const [currency, amount] = typeof value === 'number' ? ['', value] : [value.currency, value.amount]
    groups.set(currency, [...(groups.get(currency) ?? []), amount * factor])
  }
  const fold = (list: number[]) =>
    how === 'min' ? Math.min(...list) : how === 'max' ? Math.max(...list) : list.reduce((a, b) => a + b, 0) / (how === 'average' ? list.length : 1)
  return [...groups].map(([currency, list]) => [currency, fold(list)])
}

export const shown = (column: Column | undefined, currency: string, n: number) => (currency && column ? cellText({ ...column, type: 'money' }, { amount: n, currency }) : plain(n))

/** One number about some items, as text. Money stays apart by currency until there are rates. */
export function measure(items: Item[], how: Measure, column?: Column, times?: Column): string {
  const found = figures(items, how, column, times)
  if (!found.length) return column?.type === 'money' ? shown(column, (column.settings as { currency?: string }).currency ?? 'ILS', 0) : '0'
  return found.map(([currency, n]) => shown(column, currency, n)).join(' + ')
}

/** The items that are in one of the chosen lanes, for every column that has a choice. */
export function narrow(items: Item[], columns: Column[], chosen: Record<string, string[]>, today = new Date()): Item[] {
  return Object.entries(chosen).reduce((left, [columnId, ids]) => {
    const column = columns.find((c) => c.id === columnId)
    if (!column || !ids.length) return left
    const keep = new Set(lanes(column, left, today).flatMap((l) => (ids.includes(l.id) ? l.items : [])))
    return left.filter((i) => keep.has(i))
  }, items)
}
