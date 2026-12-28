import type { BoardData, Column, Item } from '../../shared/types'
import { checkboxUI } from './checkbox/ui'
import { dateUI } from './date/ui'
import { family } from './family'
import { levelUI } from './level/ui'
import { linkUI } from './link/ui'
import { moneyUI } from './money/ui'
import { numberUI } from './number/ui'
import { cellText } from './registry'
import { statusUI } from './status/ui'
import { tagUI } from './tag/ui'
import { tagsUI } from './tags/ui'
import { textUI } from './text/ui'
import type { ColumnUI } from './ui-contract'

/** How each column type looks. The ids match the ones in registry.ts. */
const columnUIs: Record<string, ColumnUI> = {
  status: statusUI,
  date: dateUI,
  checkbox: checkboxUI,
  number: numberUI,
  tag: tagUI,
  tags: tagsUI,
  level: levelUI,
  money: moneyUI,
  link: linkUI,
  text: textUI,
}
export { Converter, CurrencyChoices } from './money/converter'
export { RatesNote, useRates } from './money/rates'
export const hasColumnUI = (type: string) => type in columnUIs

export interface CellActions {
  setValue(itemId: string, columnId: string, value: unknown): void
  setSettings(columnId: string, settings: unknown): void
}

/** What a cell may need to know about the rest of the board. */
type Around = Pick<BoardData, 'columns' | 'items'>

/** The item this one is inside. Only the `level` type points at other items, so only it pays for the lookup. */
const parentName = (data: Around, column: Column, item: Item) => (column.type === 'level' ? family([column], data.items)?.parentOf(item)?.name : undefined)

/** One value, in a table row or in the item panel. */
export function Cell({ item, column, data, actions, big }: { item: Item; column: Column; data: Around; actions: CellActions; big?: boolean }) {
  const value = item.values[column.id] ?? null
  const ui = columnUIs[column.type]
  // The column type was taken out of the app. Its values stay readable.
  if (!ui) return <span className="block px-3 text-soft">{cellText(column, value)}</span>
  // Worked out by a function: nothing to edit.
  if (column.id.startsWith('fn:')) return <span dir="auto" className="block px-3">{cellText(column, value)}</span>
  const View = big ? ui.Editor : ui.Cell
  return (
    <View
      value={value}
      settings={column.settings}
      label={`${column.name} for ${item.name}`}
      onChange={(v) => actions.setValue(item.id, column.id, v)}
      onSettings={(s) => actions.setSettings(column.id, s)}
      parent={parentName(data, column, item)}
      ofType={(typeId) => {
        const found = family([column], data.items)
        return found ? data.items.filter((i) => found.typeOf(i)?.id === typeId) : []
      }}
    />
  )
}

/** The filled values of an item in short, for cards and lists. */
export function Badges({ item, columns, data }: { item: Item; columns: Column[]; data: Around }) {
  const filled = columns.filter((c) => item.values[c.id] !== undefined && item.values[c.id] !== null && !columnUIs[c.type]?.shownBySquare)
  const chips = filled.filter((c) => columnUIs[c.type]?.Badge)
  const words = filled.filter((c) => !columnUIs[c.type]?.Badge)
  return (
    <>
      {chips.map((c) => {
        const Badge = columnUIs[c.type]!.Badge!
        return <Badge key={c.id} value={item.values[c.id]} settings={c.settings} parent={parentName(data, c, item)} />
      })}
      {words.map((c) => (
        <span key={c.id} dir="auto" className="max-w-full truncate text-sm text-soft">
          {cellText(c, item.values[c.id])}
        </span>
      ))}
    </>
  )
}
