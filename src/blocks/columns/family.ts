// What is inside what, from the board's first `level` column. All reading of types and parents goes through here.
import type { Column, Item } from '../../shared/types'
import type { LevelSettings, LevelType, LevelValue } from './level/logic'
import { progressColumn } from './registry'

// Parts may not import from a column type's folder, so its types come through here.
export type { LevelSettings, LevelType, LevelValue }

export interface Family {
  column: Column
  types: LevelType[]
  typeOf(item: Item): LevelType | undefined
  /** Only a parent that is here and has the type this one goes into. */
  parentOf(item: Item): Item | undefined
  childrenOf(item: Item): Item[]
  /** Everything inside, at any depth. */
  inside(item: Item): Item[]
  /** The parents, nearest first. */
  above(item: Item): Item[]
}

// Boards hold thousands of items and this is asked per card and cell, so each list of items is indexed once.
const known = new WeakMap<Item[], Family>()

export function family(columns: Column[], items: Item[]): Family | undefined {
  const column = columns.find((c) => c.type === 'level')
  if (!column) return undefined
  const cached = known.get(items)
  if (cached?.column === column) return cached

  const types = (column.settings as LevelSettings).options
  const byType = new Map(types.map((t) => [t.id, t]))
  const byId = new Map(items.map((i) => [i.id, i]))
  const value = (i: Item) => i.values[column.id] as LevelValue | undefined
  const typeOf = (i: Item) => byType.get(value(i)?.type ?? '')
  const parentOf = (i: Item) => {
    const into = typeOf(i)?.inside
    const parent = byId.get(value(i)?.parent ?? '')
    return into && parent && typeOf(parent)?.id === into ? parent : undefined
  }
  const children = new Map<string, Item[]>()
  for (const item of items) {
    const parent = parentOf(item)
    if (!parent) continue
    const list = children.get(parent.id)
    if (list) list.push(item)
    else children.set(parent.id, [item])
  }
  const childrenOf = (i: Item) => children.get(i.id) ?? []
  const inside = (i: Item): Item[] => childrenOf(i).flatMap((c) => [c, ...inside(c)])
  const above = (i: Item): Item[] => {
    const parent = parentOf(i)
    return parent ? [parent, ...above(parent)] : []
  }
  const made = { column, types, typeOf, parentOf, childrenOf, inside, above }
  known.set(items, made)
  return made
}

/** The other cells to set when a progress value changes and status follows: everything inside, and parents that now agree. */
export function followed(columns: Column[], items: Item[], itemId: string, columnId: string, value: unknown): [string, unknown][] {
  const found = family(columns, items)
  const by = progressColumn(columns)
  const item = items.find((i) => i.id === itemId)
  if (!found || !(found.column.settings as LevelSettings).follow || by?.id !== columnId || !item) return []
  // What an empty cell means.
  const empty = by.type === 'status' ? 'todo' : by.type === 'checkbox' ? false : null
  const next = value ?? empty
  const changed = new Set([itemId, ...found.inside(item).map((i) => i.id)])
  const now = (i: Item) => (changed.has(i.id) ? next : (i.values[by.id] ?? empty))
  for (const parent of found.above(item)) {
    if (!found.childrenOf(parent).every((c) => now(c) === next)) break
    changed.add(parent.id)
  }
  return items.filter((i) => i.id !== itemId && changed.has(i.id) && (i.values[by.id] ?? empty) !== next).map((i) => [i.id, value])
}
