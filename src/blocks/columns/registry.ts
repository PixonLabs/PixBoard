import type { Column, Item, Progress } from '../../shared/types'
import { checkbox } from './checkbox/logic'
import type { ColumnLogic } from './contract'
import { date } from './date/logic'
import { number } from './number/logic'
import { status } from './status/logic'
import { tag } from './tag/logic'
import { text } from './text/logic'

/** Every column type. Add a line here and one in ui-registry.ts to plug in a new one. */
export const columnTypes: ColumnLogic[] = [status, date, checkbox, number, tag, text]

export const findColumnType = (id: string): ColumnLogic | undefined => columnTypes.find((t) => t.id === id)

/** The text of a cell, also when its column type was taken out of the app. */
export function cellText(column: Column, value: unknown): string {
  if (value === null || value === undefined) return ''
  const type = findColumnType(column.type)
  return type ? type.toText(value, column.settings) : typeof value === 'string' ? value : JSON.stringify(value)
}

/** The types that track progress, strongest first. */
export const progressTypes: string[] = columnTypes
  .filter((t) => t.progress)
  .sort((a, b) => b.progress!.rank - a.progress!.rank)
  .map((t) => t.id)

/** The column that decides the color of a board's squares. */
export function progressColumn(columns: Column[]): Column | undefined {
  for (const type of progressTypes) {
    const column = columns.find((c) => c.type === type)
    if (column) return column
  }
  return undefined
}

export function progressOf(type: string | null | undefined, value: unknown): Progress {
  return (type && findColumnType(type)?.progress?.of(value ?? null)) || 'todo'
}

export function itemProgress(columns: Column[], item: Item): Progress {
  const column = progressColumn(columns)
  return progressOf(column?.type, column && item.values[column.id])
}
