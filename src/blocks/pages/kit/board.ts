// What a page knows about its board, and the ways it has to change it: messages to the app around the frame.
import { useCallback, useDeferredValue, useMemo, useRef, useSyncExternalStore } from 'react'
import type { BoardData, Column, Item } from '../../../shared/types'
import { family } from '../../columns/family'
import { findColumnType, progressColumn } from '../../columns/registry'
import { narrow, search } from '../../parts/data'
import type { BoardActions } from '../../views/contract'

export const say = (message: unknown) => parent.postMessage(message, '*')

/** A little under the host's limit of 20 a second, which drops what is over it. */
const PACE = 15
const waiting: unknown[] = []
let sent: number[] = []
let later: ReturnType<typeof setTimeout> | undefined
function drain() {
  later = undefined
  const now = Date.now()
  sent = sent.filter((at) => now - at < 1000)
  while (waiting.length && sent.length < PACE) {
    sent.push(now)
    say(waiting.shift())
  }
  if (waiting.length) later = setTimeout(drain, sent[0]! + 1000 - now)
}
/** A change to the board: the first go at once, a burst of them in turn. */
function change(message: unknown) {
  waiting.push(message)
  if (later === undefined) drain()
}

const told = new Set<string>()
/** What went wrong, for the app to show: each once. */
export function report(text: string) {
  const short = text.slice(0, 500) || 'Unknown error'
  if (told.has(short) || told.size >= 10) return
  told.add(short)
  say({ do: 'error', text: short })
}

function store<T>(value: T) {
  const told = new Set<() => void>()
  const get = () => value
  const listen = (tell: () => void) => (told.add(tell), () => void told.delete(tell))
  return {
    get,
    set(next: T) {
      value = next
      told.forEach((tell) => tell())
    },
    use: () => useSyncExternalStore(listen, get),
  }
}

export interface Data {
  columns: Column[]
  items: Item[]
  /** Which column each name in the page's code stands for. */
  keys: Record<string, string>
}
export const data = store<Data>({ columns: [], items: [], keys: {} })
export const saved = store<Record<string, unknown>>({})
const query = store('')
/** The columns of the Filters pieces on screen. Only those narrow, so nothing stays hidden with no way to see why. */
export const filterable = store<string[][]>([])

const lately = new Map<string, ReturnType<typeof setTimeout>>()
/** Sends a saved value, at most a few times a second for one name. */
function keep(key: string) {
  if (lately.has(key)) return
  const send = () => say({ do: 'save', key, value: saved.get()[key] })
  send()
  const sent = saved.get()[key]
  lately.set(
    key,
    setTimeout(() => {
      lately.delete(key)
      if (saved.get()[key] !== sent) keep(key)
    }, 300),
  )
}

/** Like useState, remembered on this device for this app. */
export function useSaved<T>(key: string, initial: T): [T, (next: T | ((old: T) => T)) => void] {
  const all = saved.use()
  const first = useRef(initial)
  const set = useCallback(
    (next: T | ((old: T) => T)) => {
      const old = key in saved.get() ? (saved.get()[key] as T) : first.current
      saved.set({ ...saved.get(), [key]: typeof next === 'function' ? (next as (old: T) => T)(old) : next })
      keep(key)
    },
    [key],
  )
  return [key in all ? (all[key] as T) : first.current, set]
}

export function columnId(key: string): string {
  const { keys } = data.get()
  if (!Object.hasOwn(keys, key)) {
    const text = `There is no column "${key}". Columns: ${Object.keys(keys).join(', ')}`
    report(text)
    throw new Error(text)
  }
  return keys[key]!
}

type Loose = Record<string, any>
const options = (column: Column | undefined) => ((column?.settings as { options?: Loose[] } | undefined)?.options ?? []) as Loose[]

/** A cell as a page reads it. A column that was removed reads as null. */
function read(column: Column | undefined, item: Item, items: Item[]): unknown {
  if (!column) return null
  const value = item.values[column.id] as any
  const option = (id: unknown) => options(column).find((o) => o.id === id)
  if (column.type === 'tag') return option(value) ?? null
  if (column.type === 'tags') return ((value ?? []) as string[]).flatMap((id) => option(id) ?? [])
  if (column.type === 'status') return value ?? 'todo'
  if (column.type === 'checkbox') return value === true
  if (column.type === 'level') {
    const type = option(value?.type)
    return type ? { id: type.id, name: type.name, color: type.color, parent: family([column], items)!.parentOf(item)?.id ?? null } : null
  }
  return value ?? null
}

/** A value from a page, as the cell holds it. null empties. An option's object stands for its id. */
function write(column: Column | undefined, value: any): unknown {
  if (value === undefined || value === null || value === '') return null
  const id = (v: any) => (v && typeof v === 'object' ? v.id : v)
  if (column?.type === 'tag') return id(value)
  if (column?.type === 'tags') return [value].flat().map(id)
  if (column?.type === 'level') {
    if (typeof value === 'string') return { type: value }
    const type = value.type ?? value.id
    return value.parent ? { type, parent: value.parent } : { type }
  }
  return value
}

/** Names and values as the board has them: by column id. */
export function toColumns(values: Loose): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(values).map(([key, value]) => {
      const id = columnId(key)
      return [id, write(data.get().columns.find((c) => c.id === id), value)]
    }),
  )
}

const warned = new Set<string>()
// Asked for by React, promises and JSON, not by the page.
const QUIET = ['then', 'toJSON', '$$typeof', '@@iterator', 'key', 'ref', 'nodeType']
/** Reading what is not there gives undefined, and says so once: a wrong name would else show as an empty screen. */
function strict<T extends object>(object: T, what: string): T {
  return new Proxy(object, {
    get(target, name) {
      if (typeof name === 'string' && !(name in target) && !QUIET.includes(name) && !warned.has(`${what}.${name}`)) {
        warned.add(`${what}.${name}`)
        say({ do: 'warn', text: `${what} has no "${name}". It has: ${Object.keys(target).join(', ')}`.slice(0, 500) })
      }
      return Reflect.get(target, name)
    },
  })
}

interface PageData {
  board: BoardData
  items: Loose[]
  columns: Loose
}
// Made once for each change, and shared by the page and its pieces.
const made = new WeakMap<Data, PageData>()

export function pageData(from: Data): PageData {
  let found = made.get(from)
  if (found) return found
  const column = (id: string) => from.columns.find((c) => c.id === id)
  const names = Object.entries(from.keys)
  found = {
    board: { board: { id: '', name: '', view: '' }, groups: [{ id: 'g', name: 'Items', position: 'a0' }], apps: [], columns: from.columns, items: from.items },
    items: from.items.map((item) => strict({ id: item.id, name: item.name, ...Object.fromEntries(names.map(([key, id]) => [key, read(column(id), item, from.items)])) }, 'An item')),
    columns: strict(Object.fromEntries(names.map(([key, id]) => [key, { name: column(id)?.name ?? key, options: options(column(id)) }])), 'columns'),
  }
  made.set(from, found)
  return found
}

const trash = (items: string[]) => change({ do: 'trash', items })
const nothing = () => {}

/** The board's actions, for the pieces. A frame has no way to change columns or groups. */
export const actions: BoardActions = {
  setValue: (item, column, value) => change({ do: 'set', item, column, value }),
  // shortcut: only the converter's settings pass. A piece cannot add an option to a column, when pages need it add a message for it.
  setSettings: (column, settings) => {
    const { currency, custom } = settings as { currency?: string; custom?: Record<string, number> }
    if (currency) change({ do: 'money', column, currency, custom })
  },
  addItem: (_, name, values) => (change({ do: 'add', name, values }), ''),
  renameItem: (item, name) => change({ do: 'rename', item, name }),
  removeItem: (item) => trash([item.id]),
  removeItems: (items) => trash(items.map((i) => i.id)),
  tapSquare(item) {
    const column = progressColumn(data.get().columns)
    const next = column && findColumnType(column.type)!.progress!.next(item.values[column.id] ?? null, column.settings)
    if (column) change({ do: 'set', item: item.id, column: column.id, value: next })
  },
  trash: () => new Promise(nothing),
  restore: nothing,
  purge: async () => {},
  addColumn: nothing,
  renameColumn: nothing,
  removeColumn: nothing,
  addGroup: nothing,
  renameGroup: nothing,
  removeGroup: nothing,
}

export const open = (item: string) => say({ do: 'open', item })
export const screen = (screen: string) => say({ do: 'screen', screen })

const api = {
  add: (name: string, values: Loose = {}) => change({ do: 'add', name, values: Object.fromEntries(Object.entries(toColumns(values)).filter(([, v]) => v !== null)) }),
  update(item: string, { name, ...values }: Loose) {
    const cells = Object.entries(toColumns(values))
    if (name) change({ do: 'rename', item, name })
    for (const [column, value] of cells) change({ do: 'set', item, column, value })
  },
  remove: (items: string | string[]) => trash([items].flat()),
  open,
  screen,
  openTrash: () => say({ do: 'openTrash' }),
}

export function useBoard() {
  const now = data.use()
  return useMemo(() => {
    const { items, columns } = pageData(now)
    return { items, columns, ...api }
  }, [now])
}

interface Kept {
  groupBy?: Record<string, string>
  hidden?: Record<string, string[]>
  filters?: Record<string, string[]>
}

/** What search, filters and the other view pieces share, and the items left after them. */
export function useView() {
  const now = data.use()
  const [kept, setKept] = useSaved<Kept>('_view', {})
  const text = query.use()
  const listed = filterable.use()
  const wanted = useDeferredValue(text.trim().toLowerCase())
  const filters = Object.fromEntries(Object.entries(kept.filters ?? {}).filter(([column]) => listed.some((list) => list.includes(column))))
  const left = narrow(search(now.items, now.columns, wanted), now.columns, filters, { all: now.items })
  const ids = new Set(left.map((i) => i.id))
  return {
    query: text,
    setQuery: query.set,
    items: pageData(now).items.filter((i) => ids.has(i.id)),
    groupBy: kept.groupBy ?? {},
    setGroupBy: (part: string, column: string) => setKept((k) => ({ ...k, groupBy: { ...k.groupBy, [part]: column } })),
    hidden: kept.hidden ?? {},
    setHidden: (part: string, keys: string[]) => setKept((k) => ({ ...k, hidden: { ...k.hidden, [part]: keys } })),
    filters,
    setFilters: (next: Record<string, string[]>) => setKept((k) => ({ ...k, filters: next })),
  }
}
export type View = ReturnType<typeof useView>
