import { anyApp, APP_SIZE, CODE_SIZE, type AnyApp, type Part, type ReactApp } from '../../shared/mini-app'
import type { Column } from '../../shared/types'
import type { LevelSettings } from '../columns/family'
import { cleanValue } from '../columns/registry'

/** Column types a lane or a section can be made from. */
export const GROUPABLE = ['tag', 'status', 'checkbox', 'date', 'level']
export const SUMMABLE = ['number', 'money']

/** The parts an app places: in a screen, or side by side in a row. */
const childrenOf = (p: Part) => (p.type === 'row' ? p.parts : [])

function checkPages(app: ReactApp, columns: Column[]): { app?: ReactApp; errors: string[] } {
  const errors: string[] = []
  if (JSON.stringify({ ...app, screens: app.screens.map((s) => ({ ...s, code: undefined })), functions: app.functions && { ...app.functions, code: undefined } }).length > APP_SIZE) errors.push('The app is too big')
  if (app.screens.map((s) => s.code ?? '').join('').length + (app.functions?.code.length ?? 0) > CODE_SIZE) errors.push('The pages are too big')
  if (new Set(app.screens.map((s) => s.id)).size !== app.screens.length) errors.push('Two screens have the same id')
  for (const [key, id] of Object.entries(app.keys)) if (!columns.some((c) => c.id === id)) errors.push(`${key}: there is no column "${id}"`)
  const list = app.functions?.list ?? []
  const names = new Set<string>()
  for (const f of list) {
    if (names.has(f.name) || Object.hasOwn(app.keys, f.name)) errors.push(`${f.name}: this name is used twice`)
    names.add(f.name)
    if ((f.kind === 'value' || f.kind === 'total') && !f.gives) errors.push(`${f.name}: a ${f.kind} needs "gives"`)
    if (f.kind === 'rule' && !f.on) errors.push(`${f.name}: a rule needs "on"`)
    const named = (words: string[] | undefined, more: string[]) => words?.forEach((w) => Object.hasOwn(app.keys, w) || more.includes(w) || errors.push(`${f.name}: there is no column "${w}"`))
    named(f.changes, ['name', 'add', 'trash'])
    named(f.on, ['add'])
  }
  return errors.length ? { errors } : { app, errors }
}

/** Checks the shape of an app, then what it means on this board. */
export function checkApp(input: unknown, columns: Column[]): { app?: AnyApp; errors: string[] } {
  const parsed = anyApp.safeParse(input)
  if (!parsed.success) return { errors: parsed.error.issues.slice(0, 5).map((i) => `${i.path.join('.') || 'app'}: ${i.message}`) }
  const app = parsed.data
  if (app.format !== 1) return checkPages(app, columns)
  const errors: string[] = []
  const code = app.parts.flatMap((p) => (p.type === 'html' ? [p.code ?? ''] : [])).join('')
  if (JSON.stringify({ ...app, parts: app.parts.map((p) => (p.type === 'html' ? { ...p, code: undefined } : p)) }).length > APP_SIZE) errors.push('The app is too big')
  if (code.length > CODE_SIZE) errors.push('The custom screens are too big')

  const parts = new Map(app.parts.map((p) => [p.id, p]))
  if (parts.size !== app.parts.length) errors.push('Two parts have the same id')
  if (new Set(app.screens.map((s) => s.id)).size !== app.screens.length) errors.push('Two screens have the same id')
  const used = [...app.screens.flatMap((s) => s.parts), ...app.parts.flatMap(childrenOf)]
  for (const id of used) if (!parts.has(id)) errors.push(`There is no part "${id}"`)
  if (new Set(used).size !== used.length) errors.push('A part is used twice')
  for (const p of app.parts) if (!used.includes(p.id)) errors.push(`Part "${p.id}" is not on any screen`)

  const column = (where: string, id: string, types?: string[]) => {
    const found = columns.find((c) => c.id === id)
    if (!found) errors.push(`${where}: there is no column "${id}"`)
    else if (types && !types.includes(found.type)) errors.push(`${where}: column "${found.name}" must be ${types.join(' or ')}, and it is a ${found.type} column`)
  }
  const values = (where: string, set: Record<string, unknown> = {}) => {
    for (const [id, value] of Object.entries(set)) {
      column(where, id)
      const found = columns.find((c) => c.id === id)
      if (found && cleanValue(found, value) === undefined) errors.push(`${where}: that value does not fit "${found.name}"`)
    }
  }
  const measured = (where: string, m: { measure: string; column?: string; times?: string }) => {
    if (m.measure !== 'count' && !m.column) errors.push(`${where}: ${m.measure} needs a column`)
    // A count takes any column: it only counts the items.
    if (m.column) column(where, m.column, m.measure === 'count' ? undefined : SUMMABLE)
    if (m.times) column(where, m.times, ['number'])
  }
  const level = columns.find((c) => c.type === 'level')
  const types = (level?.settings as LevelSettings | undefined)?.options ?? []
  for (const p of app.parts) {
    if ('only' in p && p.only && !types.some((t) => t.id === p.only)) {
      errors.push(`${p.id}: "only" must be the id of a type of the level column: ${types.map((t) => `"${t.id}" (${t.name})`).join(', ') || 'the board has none, so add a level column with types'}`)
    }
    if ('children' in p && p.children && !types.some((t) => t.inside)) errors.push(`${p.id}: "children" needs a level column where one type goes inside another (settings.options[].inside)`)
    if (p.type === 'cards' || p.type === 'list') {
      if (p.groupBy) column(p.id, p.groupBy, GROUPABLE)
      p.fields?.forEach((c) => column(p.id, c))
      if (p.type === 'cards' && p.total) measured(p.id, p.total)
    }
    if (p.type === 'table') p.columns.forEach((c) => column(p.id, c))
    if (p.type === 'number') measured(p.id, p)
    if (p.type === 'add') values(p.id, p.values)
    if (p.type === 'calendar') {
      column(p.id, p.date, ['date'])
      if (p.colorBy) column(p.id, p.colorBy, ['tag', 'status'])
    }
    if (p.type === 'chart') {
      column(p.id, p.groupBy, GROUPABLE)
      measured(p.id, p)
    }
    if (p.type === 'filters') p.columns.forEach((c) => column(p.id, c, GROUPABLE))
    if (p.type === 'show-hide') {
      const target = parts.get(p.for)?.type
      if (target !== 'cards' && target !== 'list') errors.push(`${p.id}: "for" must name a cards or list part`)
    }
    if (p.type === 'switcher') {
      p.choices.forEach((c) => column(p.id, c, GROUPABLE))
      const target = parts.get(p.for)?.type
      if (target !== 'cards' && target !== 'list') errors.push(`${p.id}: "for" must name a cards or list part`)
    }
    if (p.type === 'button') {
      const a = p.action
      if (a.do === 'add') values(p.id, a.values)
      if (a.do === 'screen' && !app.screens.some((s) => s.id === a.screen)) errors.push(`${p.id}: there is no screen "${a.screen}"`)
      if (a.do === 'trashAll') {
        column(p.id, a.column, ['tag', 'status', 'checkbox'])
        values(p.id, { [a.column]: a.value })
      }
    }
    if (childrenOf(p).some((id) => parts.get(id)?.type === 'row')) errors.push('A row cannot hold a row')
  }
  return errors.length ? { errors } : { app, errors }
}
