import type { ComponentType } from 'react'
import type { BoardData, Column, Item } from '../../shared/types'
import type { CellActions } from '../columns/ui-registry'

/** One change a function of an app asks for, checked, by column id. */
export type Change =
  | { do: 'set'; item: string; column: string; value: unknown }
  | { do: 'rename'; item: string; name: string }
  | { do: 'add'; name: string; values: Record<string, unknown> }
  | { do: 'trash'; item: string }

/** Everything a view can do to a board. The board screen provides these. */
export interface BoardActions extends CellActions {
  /** Returns the new item's id. */
  addItem(groupId: string, name: string, values?: Record<string, unknown>): string
  renameItem(itemId: string, name: string): void
  removeItem(item: Item): void
  /** Several at once, with one Undo. */
  removeItems(items: Item[]): void
  /** A function's changes, all with one Undo. "quiet": say nothing when there is nothing to change. */
  applyChanges(changes: Change[], title: string, quiet?: boolean): void
  /** The deleted items, newest first. */
  trash(): Promise<Item[]>
  restore(item: Item): void
  /** Deletes for good. There is no way back. */
  purge(itemIds: string[]): Promise<void>
  /** Moves the item along, by the column that tracks progress. */
  tapSquare(item: Item): void
  addColumn(type: string): void
  renameColumn(id: string, name: string): void
  removeColumn(column: Column): void
  addGroup(name: string): void
  renameGroup(groupId: string, name: string): void
  removeGroup(groupId: string): void
}

export interface ViewProps {
  data: BoardData
  /** The items to show, already filtered by search. */
  items: Item[]
  searching: boolean
  actions: BoardActions
  onOpen(itemId: string): void
}

export interface View {
  id: string
  name: string
  /** The name on a phone. Left out when the view needs a wide screen. */
  phoneName?: string
  /** The column type this view can't work without. */
  needs?: { type: string; why: string }
  Component: ComponentType<ViewProps>
}
