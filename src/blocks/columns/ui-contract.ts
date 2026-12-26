import type { ComponentType } from 'react'

export interface CellProps<Value = any, Settings = any> {
  value: Value | null
  settings: Settings
  /** Says which cell this is, for screen readers. */
  label: string
  onChange(value: Value | null): void
  onSettings(settings: Settings): void
  /** The board's items of one type, for a cell that points at another item. */
  ofType(typeId: string): { id: string; name: string }[]
  /** The name of the item this one points at, when that still counts. */
  parent?: string
}

/** How a column type looks. */
export interface ColumnUI<Value = any, Settings = any> {
  /** In a table row. */
  Cell: ComponentType<CellProps<Value, Settings>>
  /** In the item panel, with more room. */
  Editor: ComponentType<CellProps<Value, Settings>>
  /** On a card or list row, read only. Plain text when left out. */
  Badge?: ComponentType<{ value: Value; settings: Settings; parent?: string }>
  /** The item's square already shows this value, so cards leave it out. */
  shownBySquare?: boolean
}
