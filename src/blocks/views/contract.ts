import type { ComponentType } from 'react'
import type { BoardData, Item } from '../../shared/types'
import type { CellActions } from '../columns/ui-registry'

/** Everything a view can do to a board. The board screen provides these. */
export interface BoardActions extends CellActions {
  addItem(groupId: string, name: string): void
  renameItem(itemId: string, name: string): void
  /** Moves the item along, by the column that tracks progress. */
  tapSquare(item: Item): void
  addColumn(type: string): void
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
