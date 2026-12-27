// The host of an app's functions: the hidden frame they run in (public/functions.html), and the checks on all it says.
import { z } from 'zod'
import type { AppFunction, ReactApp } from '../../shared/mini-app'
import { rates, type Custom } from '../../shared/rates'
import type { BoardData, Column, Item } from '../../shared/types'
import { family } from '../columns/family'
import { cleanValue, findColumnType } from '../columns/registry'
import { day } from '../parts/data'
import type { Change } from '../views/contract'
import { read, write } from './cells'

/** Longer than the frame's own 2 seconds: this is for a frame that died. */
const LIMIT = 6000

const result = z.union([z.object({ error: z.string().max(500) }), z.object({ ok: z.unknown() })])
const reply = z.union([
  z.object({ id: z.number(), values: z.record(z.string(), z.record(z.string(), result)), totals: z.record(z.string(), result) }),
  z.object({ id: z.number(), error: z.string().max(500) }),
  z.object({ id: z.number(), ok: z.unknown() }),
])
type Reply = z.infer<typeof reply>

export interface Functions {
  ask(request: { js: string; call: 'values' | 'run'; args: object }): Promise<Reply>
  close(): void
}

/** One frame for one app, made at the first request. Requests go one after another. */
export function openFunctions(): Functions {
  let frame: HTMLIFrameElement | undefined
  let last = 0
  let closed = false
  let stop: (() => void) | undefined
  let queue: Promise<unknown> = Promise.resolve()
  const drop = () => {
    frame?.remove()
    frame = undefined
  }
  const send = (request: object) =>
    new Promise<Reply>((done, fail) => {
      if (closed) return fail(new Error('Closed'))
      const id = ++last
      const post = () => frame!.contentWindow!.postMessage({ ...request, id }, '*')
      const end = () => {
        clearTimeout(limit)
        window.removeEventListener('message', hear)
        stop = undefined
      }
      const hear = (e: MessageEvent) => {
        if (!frame || e.source !== frame.contentWindow) return
        if (e.data === 'up') return post()
        const said = reply.safeParse(e.data).data
        if (said?.id !== id) return
        end()
        done(said)
      }
      const limit = setTimeout(() => {
        end()
        drop()
        fail(new Error('It took too long'))
      }, LIMIT)
      stop = () => {
        end()
        fail(new Error('Closed'))
      }
      window.addEventListener('message', hear)
      if (frame) return post()
      frame = document.createElement('iframe')
      // Never allow-same-origin: that would hand the code the whole app.
      frame.setAttribute('sandbox', 'allow-scripts')
      frame.setAttribute('aria-hidden', 'true')
      frame.hidden = true
      frame.src = '/functions.html'
      document.body.appendChild(frame)
    })
  return {
    ask(request) {
      const next = queue.then(() => send(request))
      queue = next.catch(() => {})
      return next
    },
    close() {
      closed = true
      stop?.()
      drop()
    },
  }
}

/** The value functions of an app. An app from a file was not checked: a name a column already has is left out. */
const valueFunctions = (app: ReactApp) => (app.functions?.list ?? []).filter((f) => f.kind === 'value' && f.gives && !Object.hasOwn(app.keys, f.name))

/** A function's result as a column would hold it. */
export const columnOf = (f: AppFunction): Column => ({ id: `fn:${f.name}`, type: f.gives!, name: f.title, settings: findColumnType(f.gives!)!.defaultSettings, position: '~' })

/** What pages see of the value functions: columns that are not stored, and their names. */
export const workedColumns = (app: ReactApp) => valueFunctions(app).map(columnOf)
export const workedKeys = (app: ReactApp): Record<string, string> => Object.fromEntries(valueFunctions(app).map((f) => [f.name, `fn:${f.name}`]))

/** The items as a function reads them: by the names of the columns, as a page does. */
export function itemsOf(app: ReactApp, data: Pick<BoardData, 'columns' | 'items'>): Record<string, unknown>[] {
  const names = Object.entries(app.keys).map(([key, id]) => [key, data.columns.find((c) => c.id === id)] as const)
  return data.items.map((item) => ({ id: item.id, name: item.name, ...Object.fromEntries(names.map(([key, column]) => [key, read(column, item, data.items)])) }))
}

const shown = (value: unknown) => (typeof value === 'number' ? String(value) : (JSON.stringify(value) ?? String(value))).slice(0, 60)

/** A function's result as its "gives" says it is, or an error. Nothing is empty. */
function clean(f: AppFunction, value: unknown): unknown {
  if (value === null || value === undefined) return null
  const found = cleanValue(columnOf(f), value)
  if (found === undefined) throw new Error(`It gave ${shown(value)}, which does not fit "${f.gives}"`)
  return found
}

export interface Values {
  /** By function name, then item id. Empty ones are left out. */
  values: Record<string, Record<string, unknown>>
  totals: Record<string, unknown>
  /** One line for each function that failed. */
  problems: string[]
}

export type Sources = Record<string, unknown>

/** Whether code asks for a conversion, so the rates are wanted. */
export const usesRates = (code = '') => /\bconvert\(/.test(code)

/** What one US dollar buys: the newest rates, and over them the ones the person typed. */
const perDollar = (columns: Column[]): Custom => ({ ...rates()?.per, ...columns.map((c) => (c.settings as { custom?: Custom }).custom).find(Boolean) })

/** Works out every value and total of an app. */
export async function valuesOf(fns: Functions, app: ReactApp, js: string, data: Pick<BoardData, 'columns' | 'items'>, today = day(new Date()), sources: Sources = {}, per = perDollar(data.columns)): Promise<Values> {
  const each = valueFunctions(app)
  const whole = (app.functions?.list ?? []).filter((f) => f.kind === 'total' && f.gives)
  const made: Values = { values: {}, totals: {}, problems: [] }
  if (!each.length && !whole.length) return made
  const said = await fns.ask({ js, call: 'values', args: { items: itemsOf(app, data), today, sources, per, values: each.map((f) => f.name), totals: whole.map((f) => f.name) } })
  if (!('values' in said)) throw new Error('error' in said ? said.error : 'No values came back')
  const got = (f: AppFunction, from: { ok?: unknown; error?: string } | undefined) => {
    if (!from) throw new Error('No value came back')
    if (from.error !== undefined) throw new Error(from.error)
    return clean(f, from.ok)
  }
  for (const f of each) {
    const values: Record<string, unknown> = (made.values[f.name] = {})
    let failed = false
    for (const item of data.items) {
      try {
        const value = got(f, said.values[f.name]?.[item.id])
        if (value !== null) values[item.id] = value
      } catch (error) {
        if (!failed) made.problems.push(`${f.title} does not work for “${item.name}”: ${(error as Error).message}`)
        failed = true
      }
    }
  }
  for (const f of whole) {
    try {
      made.totals[f.name] = got(f, said.totals[f.name])
    } catch (error) {
      made.totals[f.name] = null
      made.problems.push(`${f.title} does not work: ${(error as Error).message}`)
    }
  }
  return made
}

const set = z.record(z.string(), z.unknown())
const name = z.string().trim().min(1).max(200)
const entry = z.union([z.strictObject({ item: z.string(), set }), z.strictObject({ add: name, set: set.optional() }), z.strictObject({ trash: z.string() })])

/** The list an action or a rule gave, as changes to the board. One wrong entry and nothing is done. */
export function changesOf(app: ReactApp, data: Pick<BoardData, 'columns' | 'items'>, f: AppFunction, list: unknown): Change[] {
  if (list === null || list === undefined) return []
  if (!Array.isArray(list) || list.length > 200) throw new Error('It must give a list of at most 200 changes')
  const may = (word: string) => {
    if (!f.changes?.includes(word)) throw new Error(`It may not change "${word}"`)
  }
  const known = (id: string) => {
    if (!data.items.some((i) => i.id === id)) throw new Error(`There is no item "${id.slice(0, 60)}"`)
    return id
  }
  const computed = workedKeys(app)
  const cell = (key: string, value: unknown): [string, unknown] => {
    if (Object.hasOwn(computed, key)) throw new Error(`${key} is worked out by a function, so it can't be set`)
    const column = Object.hasOwn(app.keys, key) ? data.columns.find((c) => c.id === app.keys[key]) : undefined
    if (!column) throw new Error(`There is no column "${key.slice(0, 60)}"`)
    may(key)
    const written = write(column, value)
    const found = written === null ? null : cleanValue(column, written)
    if (found === undefined) throw new Error(`${shown(value)} does not fit "${column.name}"`)
    return [column.id, found]
  }
  return list.flatMap((raw: unknown): Change[] => {
    const one = entry.safeParse(raw).data
    if (!one) throw new Error(`This is not a change: ${shown(raw)}`)
    if ('trash' in one) {
      may('trash')
      return [{ do: 'trash', item: known(one.trash) }]
    }
    if ('add' in one) {
      may('add')
      const values = Object.entries(one.set ?? {}).map(([k, v]) => cell(k, v))
      return [{ do: 'add', name: one.add, values: Object.fromEntries(values.filter(([, v]) => v !== null)) }]
    }
    const item = known(one.item)
    return Object.entries(one.set).map(([key, value]): Change => {
      if (key !== 'name') {
        const [column, found] = cell(key, value)
        return { do: 'set', item, column, value: found }
      }
      may('name')
      const to = name.safeParse(value).data
      if (!to) throw new Error(`${shown(value)} is not a name`)
      return { do: 'rename', item, name: to }
    })
  })
}

/** Runs an action, or a rule for one item, and checks what it asks for. */
export async function runFunction(fns: Functions, app: ReactApp, js: string, data: Pick<BoardData, 'columns' | 'items'>, f: AppFunction, given: { input?: unknown; item?: string; before?: Item | null; today?: string; sources?: Sources; per?: Custom }): Promise<Change[]> {
  const { before } = given
  const was = before && itemsOf(app, { columns: data.columns, items: data.items.map((i) => (i.id === before.id ? before : i)) }).find((i) => i.id === before.id)
  const said = await fns.ask({ js, call: 'run', args: { name: f.name, kind: f.kind, items: itemsOf(app, data), today: given.today ?? day(new Date()), sources: given.sources ?? {}, per: given.per ?? perDollar(data.columns), input: given.input, item: given.item, before: was ?? null } })
  if ('error' in said) throw new Error(said.error)
  return changesOf(app, data, f, 'ok' in said ? said.ok : null)
}

/** How many items the changes move to the trash, with what is inside them. */
export function trashCount(changes: Change[], data: Pick<BoardData, 'columns' | 'items'>): number {
  const gone = data.items.filter((i) => changes.some((c) => c.do === 'trash' && c.item === i.id))
  const inside = family(data.columns, data.items)
  return new Set(gone.flatMap((i) => [i, ...(inside?.inside(i) ?? [])])).size
}
