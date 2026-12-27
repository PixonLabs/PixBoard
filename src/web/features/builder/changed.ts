// What an answer really did to the draft, worked out from the draft itself and never from the model's words.
import { toPages } from '../../../blocks/pages/convert'
import type { AnyApp, ReactApp } from '../../../shared/mini-app'
import type { Column, Item } from '../../../shared/types'

interface State {
  app: AnyApp | null
  columns: Column[]
  items: Item[]
}

/** The same text for the same content, however its keys are ordered. */
const key = (x: unknown) => JSON.stringify(x, (_, v) => (v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort()) : v))

function compare<T extends { id: string }>(before: T[], after: T[], words: (x: T) => string, differs: (a: T, b: T) => boolean): string[] {
  const old = new Map(before.map((x) => [x.id, x]))
  const now = new Set(after.map((x) => x.id))
  return [
    ...after.flatMap((x) => (!old.has(x.id) ? [`added ${words(x)}`] : differs(old.get(x.id)!, x) ? [`changed ${words(x)}`] : [])),
    ...before.filter((x) => !now.has(x.id)).map((x) => `removed ${words(x)}`),
  ]
}

const fresh = (before: State, after: State) => {
  const old = new Set(before.items.map((i) => i.id))
  return after.items.filter((i) => !old.has(i.id))
}

const count = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`

/** The pages of the app. An old app that stayed as it was has none to compare. */
function screensOf(state: State, after: State): ReactApp['screens'] {
  if (!after.app || after.app.format === 1) return []
  if (state.app?.format === 1) return toPages(state.app, state.columns).app.screens
  return state.app?.screens ?? []
}

/** Short phrases for what differs. Empty when nothing does. */
export function changed(before: State, after: State): string[] {
  const added = fresh(before, after)
  const samples = added.filter((i) => i.id.startsWith('sample-')).length
  const items = added.length - samples
  const old = screensOf(before, after)
  const pages = screensOf(after, after)
  const list = [
    ...compare(before.columns, after.columns, (c) => `column "${c.name}"`, (a, b) => key(a) !== key(b)),
    ...(items ? [`added ${count(items, 'item')}`] : []),
    ...(samples ? ['added sample items'] : []),
    ...compare(old, pages, (s) => `the page "${s.name}"`, (a, b) => a.code !== b.code),
    ...pages.flatMap((s) => (old.some((o) => o.id === s.id && o.name !== s.name) ? [`renamed the page "${s.name}"`] : [])),
  ]
  const logic = (state: State) => (state.app && state.app.format !== 1 ? state.app : undefined)
  const [was, now] = [logic(before), logic(after)]
  const functions = compare(
    (was?.functions?.list ?? []).map((f) => ({ ...f, id: f.name })),
    (now?.functions?.list ?? []).map((f) => ({ ...f, id: f.name })),
    (f) => `the function "${f.title}"`,
    (a, b) => key(a) !== key(b),
  )
  list.push(...functions)
  if (!functions.length && was?.functions && now?.functions && was.functions.code !== now.functions.code) list.push('changed the code of the functions')
  list.push(
    ...compare(
      (was?.sources ?? []).map((s) => ({ ...s, id: s.as })),
      (now?.sources ?? []).map((s) => ({ ...s, id: s.as })),
      (s) => `the address "${s.about}"`,
      (a, b) => key(a) !== key(b),
    ),
  )
  if (before.app && after.app && before.app.name !== after.app.name) list.push('renamed the app')
  return list
}

/** What the first step put in the table, for the answer's card. */
export function dataWords(before: State, after: State): string {
  const columns = after.columns.filter((c) => !before.columns.some((b) => b.id === c.id)).length
  const items = fresh(before, after).length
  const made = [...(columns ? [count(columns, 'column')] : []), ...(items ? [count(items, 'item')] : [])]
  if (made.length) return `${made.join(' and ')} in the table`
  return key(before.columns) === key(after.columns) ? 'No change' : 'The columns changed'
}
