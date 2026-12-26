// What an answer really did to the draft, worked out from the draft itself and never from the model's words.
import type { MiniApp, Part } from '../../../shared/mini-app'
import type { Column, Item } from '../../../shared/types'

interface State {
  app: MiniApp | null
  columns: Column[]
  samples: Item[]
}

// The words on the screen. A new part type does not compile until it has some.
const PARTS: Record<Exclude<Part['type'], 'row'>, string> = {
  cards: 'the cards',
  list: 'the list',
  table: 'the table',
  number: 'a number',
  progress: 'the progress bar',
  text: 'a text',
  calendar: 'the calendar',
  chart: 'a chart',
  filters: 'a Filters button',
  'show-hide': 'a Show and hide button',
  add: 'an Add field',
  search: 'the search',
  html: 'a custom screen',
  switcher: 'a Group by switcher',
  button: 'a button',
}

/** The same text for the same content, however its keys are ordered. */
const key = (x: unknown) => JSON.stringify(x, (_, v) => (v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.entries(v).sort()) : v))

function compare<T extends { id: string }>(before: T[], after: T[], words: (x: T) => string, differs: (a: T, b: T) => boolean, was = words): string[] {
  const old = new Map(before.map((x) => [x.id, x]))
  const now = new Set(after.map((x) => x.id))
  return [
    ...after.flatMap((x) => (!old.has(x.id) ? [`added ${words(x)}`] : differs(old.get(x.id)!, x) ? [`changed ${words(x)}`] : [])),
    ...before.filter((x) => !now.has(x.id)).map((x) => `removed ${was(x)}`),
  ]
}

/** Short phrases for what differs. Empty when nothing does. */
export function changed(before: State, after: State): string[] {
  const parts = (d: State) => (d.app?.parts ?? []).flatMap((p) => (p.type === 'row' ? [] : [p]))
  // A filters button for one column shows that column's name.
  const part = (d: State) => (p: Exclude<Part, { type: 'row' }>) => {
    const only = p.type === 'filters' && p.columns.length === 1 ? d.columns.find((c) => c.id === p.columns[0]) : undefined
    return only ? `a "${only.name}" filter` : PARTS[p.type]
  }
  const screens = (d: State) => d.app?.screens ?? []
  const list = [
    ...compare(before.columns, after.columns, (c) => `column "${c.name}"`, (a, b) => key(a) !== key(b)),
    ...compare(parts(before), parts(after), part(after), (a, b) => key(a) !== key(b), part(before)),
    // A screen kept under its name is not news, whatever it holds.
    ...compare(screens(before), screens(after), (s) => `screen "${s.name}"`, (a, b) => a.name !== b.name).map((s) => s.replace(/^changed/, 'renamed')),
  ]
  if (before.app && after.app && before.app.name !== after.app.name) list.push('renamed the app')
  // apply() hands back the same array when the answer had no samples.
  if (after.samples !== before.samples) list.push('added sample items')
  if (list.length) return list
  // The order of `parts` shows nowhere: rows are compared by id.
  const layout = (d: State) => key([screens(d), (d.app?.parts ?? []).filter((p) => p.type === 'row').sort((a, b) => a.id.localeCompare(b.id))])
  return layout(before) === layout(after) ? [] : ['changed the layout']
}
