// Turns a board file into new rows: fresh ids everywhere, and only values that fit.
import { cleanValue, findColumnType } from '../../../blocks/columns/registry'
import type { BoardFile } from '../../../shared/board-file'
import { firstPositions } from '../../../shared/position'
import type { AnyApp, Part } from '../../../shared/mini-app'
import type { Column } from '../../../shared/types'
import { badRequest } from '../../platform/http'

type Ids = Map<string, string>
const fresh = (list: { id?: string }[]): Ids => new Map(list.flatMap((x) => (x.id ? [[x.id, crypto.randomUUID()] as const] : [])))

/** An app names columns in these places. A custom screen's code may name them too. */
function renamed(app: AnyApp, ids: Ids): AnyApp {
  const to = (id: string) => ids.get(id) ?? id
  // Short ids are ordinary words, which the code may use for something else.
  const inCode = (code: string) => [...ids].reduce((c, [from, into]) => (from.length >= 8 ? c.replaceAll(from, into) : c), code)
  if (app.format === 2) return { ...app, keys: Object.fromEntries(Object.entries(app.keys).map(([k, id]) => [k, to(id)])), screens: app.screens.map((s) => (s.code ? { ...s, code: inCode(s.code) } : s)) }
  const keys = (set: Record<string, unknown>) => Object.fromEntries(Object.entries(set).map(([k, v]) => [to(k), v]))
  const part = (p: Part): Part => {
    const out: any = { ...p }
    for (const key of ['groupBy', 'column', 'times', 'date', 'colorBy']) if (out[key]) out[key] = to(out[key])
    for (const key of ['fields', 'columns', 'choices']) if (out[key]) out[key] = out[key].map(to)
    if (out.values) out.values = keys(out.values)
    if (out.total?.column) out.total = { ...out.total, column: to(out.total.column) }
    if (out.action?.values) out.action = { ...out.action, values: keys(out.action.values) }
    if (out.action?.column) out.action = { ...out.action, column: to(out.action.column) }
    if (out.code) out.code = inCode(out.code)
    return out
  }
  return { ...app, parts: app.parts.map(part) }
}

export function boardRows(file: BoardFile) {
  for (const list of [file.columns, file.groups, file.items.filter((i) => i.id), file.apps])
    if (new Set(list.map((x) => x.id)).size !== list.length) throw badRequest('This file uses one id twice')
  const columnIds = fresh(file.columns)
  const groupIds = fresh(file.groups)
  const itemIds = fresh(file.items)
  const appIds = fresh(file.apps)

  const columnAt = firstPositions(file.columns.length)
  const columns: Column[] = file.columns.map((c, i) => {
    const type = findColumnType(c.type)
    const settings = type?.settings.safeParse(c.settings ?? type.defaultSettings)
    if (!type || !settings?.success) throw badRequest(`The column "${c.name}" is not valid`)
    return { id: columnIds.get(c.id)!, type: c.type, name: c.name, settings: settings.data, position: columnAt[i]! }
  })

  const named = file.groups.length ? file.groups : [{ id: '', name: 'Items' }]
  const groupAt = firstPositions(named.length)
  const groups = named.map((g, i) => ({ id: groupIds.get(g.id) ?? crypto.randomUUID(), name: g.name, position: groupAt[i]! }))

  const itemAt = firstPositions(file.items.length)
  const items = file.items.map((item, i) => {
    const values: Record<string, unknown> = {}
    for (const [from, raw] of Object.entries(item.values)) {
      const column = columns.find((c) => c.id === columnIds.get(from))
      let value = column && cleanValue(column, raw)
      if (value === undefined) continue
      // What an item is inside is another item's id.
      if (column!.type === 'level') {
        const { parent, ...rest } = value as { type: string; parent?: string }
        value = { ...rest, ...(parent && itemIds.has(parent) && { parent: itemIds.get(parent) }) }
      }
      values[column!.id] = value
    }
    const groupId = (item.groupId && groupIds.get(item.groupId)) || groups[0]!.id
    return { id: itemIds.get(item.id ?? '') ?? crypto.randomUUID(), groupId, name: item.name, notes: item.notes, position: itemAt[i]!, values }
  })

  const apps = file.apps.map((a) => ({ id: appIds.get(a.id)!, name: a.name, definition: renamed(a.definition, columnIds) }))
  const view = file.board.view.startsWith('app:') ? `app:${appIds.get(file.board.view.slice(4)) ?? ''}` : file.board.view
  return { name: file.board.name, view: view === 'app:' ? 'table' : view, columns, groups, items, apps }
}
