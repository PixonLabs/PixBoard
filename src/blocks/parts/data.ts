import { convert } from '../../shared/rates'
import { converts, localCurrency } from '../columns/registry'
import type { Measure } from '../../shared/mini-app'
import type { Column, Item } from '../../shared/types'
import type { BoardActions } from '../views/contract'
import { TAG_COLORS } from '../columns/contract'
import { family, type LevelValue } from '../columns/family'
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

/** One lane for each item that can hold others: a lane per course. `all` is the whole board, so an empty parent shows too. */
function parentLanes(column: Column, items: Item[], all: Item[], only?: string): Lane[] {
  const found = family([column], all)!
  const present = new Set(only ? [only] : items.map((i) => found.typeOf(i)?.id))
  let kinds = found.types.filter((t) => present.has(t.id))
  if (!only && !kinds.some((t) => t.inside)) kinds = found.types
  const parentTypes = new Set(kinds.flatMap((t) => t.inside ?? []))
  const list: Lane[] = all.flatMap((parent) => {
    const type = found.typeOf(parent)
    return type && parentTypes.has(type.id) ? [parent] : []
  }).map((parent, n) => ({
    id: parent.id,
    name: parent.name,
    color: n % TAG_COLORS,
    set: { type: only ?? found.types.find((t) => t.inside === found.typeOf(parent)!.id)!.id, parent: parent.id },
    items: items.filter((i) => found.parentOf(i)?.id === parent.id),
  }))
  const loose = items.filter((i) => !found.parentOf(i))
  const one = parentTypes.size === 1 ? found.types.find((t) => parentTypes.has(t.id)) : undefined
  if (loose.length) list.push({ id: '', name: one ? `No ${one.name.toLowerCase()}` : 'Not inside anything', color: 'todo', items: loose })
  return list
}

/** The lanes a column makes, in order, with the items in each. */
export function lanes(column: Column, items: Item[], { today = new Date(), all = items, only }: { today?: Date; all?: Item[]; only?: string } = {}): Lane[] {
  if (column.type === 'level') return parentLanes(column, items, all, only)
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
    lane('overdue', 'Before today', 'todo', (v) => !!date(v) && date(v)! < now),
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
  const into = converts(column) ? (column.settings as { currency: string }).currency : undefined
  for (const item of items) {
    const value = item.values[column.id] as number | { amount: number; currency: string } | undefined
    if (value === undefined || value === null) continue
    const factor = times ? Number(item.values[times.id] ?? 1) : 1
    let [currency, amount] = typeof value === 'number' ? ['', value] : [value.currency, value.amount]
    // Without a rate the amount stays in its own currency, beside the rest.
    const other = into && currency ? convert(amount, currency, into, (column.settings as { custom?: Record<string, number> }).custom) : null
    if (other !== null) [currency, amount] = [into!, other]
    groups.set(currency, [...(groups.get(currency) ?? []), amount * factor])
  }
  const fold = (list: number[]) =>
    how === 'min' ? Math.min(...list) : how === 'max' ? Math.max(...list) : list.reduce((a, b) => a + b, 0) / (how === 'average' ? list.length : 1)
  return [...groups].map(([currency, list]) => [currency, fold(list)])
}

export const shown = (column: Column | undefined, currency: string, n: number) => (currency && column ? cellText({ ...column, type: 'money' }, { amount: n, currency }) : plain(n))

/** One number about some items, as text. Money stays apart by currency, unless its column converts. */
export function measure(items: Item[], how: Measure, column?: Column, times?: Column): string {
  const found = figures(items, how, column, times)
  if (!found.length) return column?.type === 'money' ? shown(column, (column.settings as { currency?: string }).currency ?? localCurrency(), 0) : '0'
  return found.map(([currency, n]) => shown(column, currency, n)).join(' + ')
}

/** The items that are in one of the chosen lanes, for every column that has a choice. `all` is the whole board. */
export function narrow(items: Item[], columns: Column[], chosen: Record<string, string[]>, { today = new Date(), all = items }: { today?: Date; all?: Item[] } = {}): Item[] {
  return Object.entries(chosen).reduce((left, [columnId, ids]) => {
    const column = columns.find((c) => c.id === columnId)
    if (!column || !ids.length) return left
    if (column.type === 'level') {
      // A choice that lost its chip could never be turned off, so it narrows nothing.
      const live = new Set(lanes(column, all).map((l) => l.id))
      const picked = new Set(ids.filter((id) => live.has(id)))
      if (!picked.size) return left
      const found = family([column], all)!
      return left.filter((i) => picked.has(i.id) || found.above(i).some((a) => picked.has(a.id)) || (picked.has('') && !found.parentOf(i)))
    }
    const keep = new Set(lanes(column, left, { today }).flatMap((l) => (ids.includes(l.id) ? l.items : [])))
    return left.filter((i) => keep.has(i))
  }, items)
}

/** The items one part works on. `items` is what the screen's search and filters left of `all`. */
export function partItems({ only, children }: { only?: string; children?: boolean }, columns: Column[], all: Item[], items: Item[]): Item[] {
  const found = family(columns, all)
  if (!found || (!only && !children)) return items
  let list = items
  // What was found inside something keeps its parents in sight.
  if (children && items !== all) {
    const keep = new Set(items.flatMap((i) => [i, ...found.above(i)]).map((i) => i.id))
    list = all.filter((i) => keep.has(i.id))
  }
  if (only) list = list.filter((i) => found.typeOf(i)?.id === only)
  if (!children) return list
  // Shown inside its parent, so not again beside it.
  const here = new Set(list.map((i) => i.id))
  return list.filter((i) => !found.above(i).some((a) => here.has(a.id)))
}

/** What a new item of a part starts with: the part's type, and what its lane stands for. */
export function starting({ only, children }: { only?: string; children?: boolean }, columns: Column[], by?: Column, set?: unknown) {
  const found = family(columns, [])
  const type = only ?? (children ? found?.types.find((t) => !t.inside)?.id : undefined)
  const values: Record<string, unknown> = { ...(found && type && { [found.column.id]: { type } }), ...(by && set !== undefined && set !== null && { [by.id]: set }) }
  const made = found && (values[found.column.id] as LevelValue | undefined)
  /** The type's name, for "Add course". */
  return { values, name: found?.types.find((t) => t.id === made?.type)?.name.toLowerCase() }
}

/** The new value of a card dropped on a parent lane, or undefined when it cannot go there. It keeps its type. */
export function moved(by: Column, items: Item[], itemId: string, laneId: string): LevelValue | undefined {
  const found = family([by], items)!
  const item = items.find((i) => i.id === itemId)
  const type = item && found.typeOf(item)
  if (!item || !type) return undefined
  if (!laneId) return found.parentOf(item) ? { type: type.id } : undefined
  const parent = items.find((i) => i.id === laneId)
  if (!parent || !type.inside || found.typeOf(parent)?.id !== type.inside || found.parentOf(item)?.id === laneId) return undefined
  return { type: type.id, parent: laneId }
}

/** With one parent chosen in the filter, a new item of the fitting type goes into it. */
export function intoChosen(columns: Column[], items: Item[], chosen: Record<string, string[]>, values: Record<string, unknown>) {
  const found = family(columns, items)
  if (!found) return values
  const value = values[found.column.id] as LevelValue | undefined
  const picked = chosen[found.column.id]
  const parent = picked?.length === 1 ? items.find((i) => i.id === picked[0]) : undefined
  const into = found.types.find((t) => t.id === value?.type)?.inside
  if (!value || value.parent || !parent || !into || found.typeOf(parent)?.id !== into) return values
  return { ...values, [found.column.id]: { ...value, parent: parent.id } }
}

/** The items whose name, notes or any value holds the text. `query` is trimmed and in lower case. */
export function search(items: Item[], columns: Column[], query: string): Item[] {
  if (!query) return items
  return items.filter((i) => [i.name, i.notes, ...columns.map((c) => cellText(c, i.values[c.id]))].some((t) => t.toLowerCase().includes(query)))
}

/** While filtered, a new item goes into the one parent that was chosen. */
export function adding(actions: BoardActions, columns: Column[], items: Item[], chosen: Record<string, string[]>): BoardActions {
  return { ...actions, addItem: (groupId, name, values = {}) => actions.addItem(groupId, name, intoChosen(columns, items, chosen, values)) }
}
