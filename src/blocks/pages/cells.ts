// Cells as a page and a function read and write them: options as objects, empty as null.
import type { Column, Item } from '../../shared/types'
import { family } from '../columns/family'

type Loose = Record<string, any>
export const options = (column: Column | undefined) => ((column?.settings as { options?: Loose[] } | undefined)?.options ?? []) as Loose[]

/** A column whose values a function works out. It is never stored, and nobody can set it. */
export const worked = (columnId: string) => columnId.startsWith('fn:')

/** A cell as a page reads it. A column that was removed reads as null. */
export function read(column: Column | undefined, item: Item, items: Item[]): unknown {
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
export function write(column: Column | undefined, value: any): unknown {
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
