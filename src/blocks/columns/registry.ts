import type { Column, Item, Progress } from '../../shared/types'
import { checkbox } from './checkbox/logic'
import type { ColumnLogic } from './contract'
import { date } from './date/logic'
import { level } from './level/logic'
import { link } from './link/logic'
import { money } from './money/logic'
import { number } from './number/logic'
import { status } from './status/logic'
import { tag } from './tag/logic'
import { tags } from './tags/logic'
import { text } from './text/logic'

/** Every column type. Add a line here and one in ui-registry.ts to plug in a new one. */
export const columnTypes: ColumnLogic[] = [status, date, checkbox, number, money, tag, tags, level, link, text]

export const findColumnType = (id: string): ColumnLogic | undefined => columnTypes.find((t) => t.id === id)

/** The text of a cell, also when its column type was taken out of the app. */
export function cellText(column: Column, value: unknown): string {
  if (value === null || value === undefined) return ''
  const type = findColumnType(column.type)
  return type ? type.toText(value, column.settings) : typeof value === 'string' ? value : JSON.stringify(value)
}

/** A value checked against its column, or undefined when it does not fit. */
export function cleanValue(column: Pick<Column, 'type' | 'settings'>, value: unknown): unknown {
  return findColumnType(column.type)?.value(column.settings).safeParse(value).data
}

/** Settings checked against their column type, or undefined when they do not fit. */
export const cleanSettings = (type: string, settings: unknown): unknown => findColumnType(type)?.settings.safeParse(settings).data

/** The types that track progress, strongest first. */
export const progressTypes: string[] = columnTypes
  .filter((t) => t.progress)
  .sort((a, b) => b.progress!.rank - a.progress!.rank)
  .map((t) => t.id)

/** The column that decides the color of a board's squares. */
export function progressColumn(columns: Column[]): Column | undefined {
  for (const type of progressTypes) {
    const applies = findColumnType(type)!.progress!.applies
    const column = columns.find((c) => c.type === type && (!applies || applies(c.settings)))
    if (column) return column
  }
  return undefined
}

export function progressOf(type: string | null | undefined, value: unknown, settings: unknown): Progress {
  return (type && findColumnType(type)?.progress?.of(value ?? null, settings)) || 'todo'
}

export function itemProgress(columns: Column[], item: Item): Progress {
  const column = progressColumn(columns)
  return progressOf(column?.type, column && item.values[column.id], column?.settings)
}
export { converts, currencies, localCurrency, type MoneySettings } from './money/logic'
