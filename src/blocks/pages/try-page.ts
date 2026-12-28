// The check without AI: compiles a page and runs it hidden, with made-up items and with none. Real items never go in.
import type { AppFunction, ReactApp } from '../../shared/mini-app'
import type { Column, Item } from '../../shared/types'
import type { LevelSettings } from '../columns/family'
import { findColumnType } from '../columns/registry'
import { stopFrames, type Post } from '../parts/locked'
import { workedColumns, workedKeys } from './functions'
import { fromPage } from './messages'
import { boot, locked } from './send'

/** For each run. */
const LIMIT = 6000
/** After the page shows, for what its effects do. */
const SETTLE = 300

/** Six items that fit the columns, with a few cells left empty so a page meets those too. */
export function madeUp(columns: Column[]): Item[] {
  const items: Item[] = Array.from({ length: 6 }, (_, n) => ({
    id: `example-${n}`,
    groupId: 'g',
    name: `Example ${n + 1}`,
    notes: '',
    position: `a${n}`,
    values: Object.fromEntries(
      columns.flatMap((column, i) => {
        if (column.type !== 'level' && (n + i) % 5 === 4) return []
        const value = findColumnType(column.type)?.sample(column.settings, n)
        return value === null || value === undefined ? [] : [[column.id, value]]
      }),
    ),
  }))
  const level = columns.find((c) => c.type === 'level')
  if (!level) return items
  // Each goes into one of the type that holds its own.
  const types = (level.settings as LevelSettings).options
  const typeOf = (item: Item) => (item.values[level.id] as { type: string } | undefined)?.type
  for (const [n, item] of items.entries()) {
    const into = types.find((t) => t.id === typeOf(item))?.inside
    const parents = items.filter((i) => typeOf(i) === into)
    if (into && parents.length) item.values[level.id] = { type: typeOf(item), parent: parents[n % parents.length]!.id }
  }
  return items
}

function run(page: { js: string; css: string }, columns: Column[], items: Item[], keys: Record<string, string>, totals: Record<string, unknown>, found: Set<string>, only?: string) {
  return new Promise<void>((done) => {
    // In view and see-through: a frame off the screen is slowed down.
    const frame = document.createElement('iframe')
    frame.setAttribute('sandbox', 'allow-scripts allow-forms')
    frame.setAttribute('aria-hidden', 'true')
    frame.inert = true
    frame.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;border:0;opacity:0;pointer-events:none;z-index:-1'
    frame.src = '/page.html'
    let booted = false
    let wait: ReturnType<typeof setTimeout> | undefined
    const post: Post = (message) => frame.contentWindow?.postMessage(message, '*')
    const end = () => {
      clearTimeout(limit)
      clearTimeout(wait)
      window.removeEventListener('message', hear)
      frame.remove()
      done()
    }
    const limit = setTimeout(() => {
      if (!found.size) found.add('The page did not start')
      void Promise.resolve(stopFrames()).finally(end)
    }, LIMIT)
    const hear = (e: MessageEvent) => {
      if (e.source !== frame.contentWindow) return
      if (e.data === 'code?') {
        if (!booted) void boot(post, page, { columns, items, totals }, keys, {}, only)
        booted = true
        return
      }
      const said = fromPage.safeParse(e.data).data
      if (said?.do === 'error' || said?.do === 'warn') found.add(said.text)
      if (said?.do === 'ready') wait = setTimeout(end, SETTLE)
    }
    window.addEventListener('message', hear)
    document.body.appendChild(frame)
  })
}

/** What is wrong with a page, to send back to the AI. Empty when nothing was found. */
export async function tryPage(code: string, columns: Column[], keys: Record<string, string>, functions: AppFunction[] = [], only?: string): Promise<string[]> {
  if (!locked()) return ['Pages run only in the installed PixBoard apps']
  let page: { js: string; css: string }
  try {
    page = await (await import('./compile')).compilePage(code)
  } catch (error) {
    return [(error as Error).message]
  }
  // Functions are not run here: their values and totals are made up like the items.
  const app: ReactApp = { format: 3, name: '', keys, screens: [], functions: { code: '', list: functions } }
  const all = [...columns, ...workedColumns(app)]
  const totals = Object.fromEntries(functions.flatMap((f) => (f.kind === 'total' && f.gives ? [[f.name, findColumnType(f.gives)!.sample(findColumnType(f.gives)!.defaultSettings, 1)]] : [])))
  const found = new Set<string>()
  for (const items of [madeUp(all), []]) await run(page, all, items, { ...keys, ...workedKeys(app) }, totals, found, only)
  return [...found].slice(0, 5)
}
