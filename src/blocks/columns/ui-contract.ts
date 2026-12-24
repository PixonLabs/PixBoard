import type { ComponentType } from 'react'

export interface CellProps<Value = any, Settings = any> {
  value: Value | null
  settings: Settings
  /** Says which cell this is, for screen readers. */
  label: string
  onChange(value: Value | null): void
  onSettings(settings: Settings): void
}

/** How a column type looks. */
export interface ColumnUI<Value = any, Settings = any> {
  /** In a table row. */
  Cell: ComponentType<CellProps<Value, Settings>>
  /** In the item panel, with more room. */
  Editor: ComponentType<CellProps<Value, Settings>>
  /** On a card or list row, read only. Plain text when left out. */
  Badge?: ComponentType<{ value: Value; settings: Settings }>
  /** The item's square already shows this value, so cards leave it out. */
  shownBySquare?: boolean
}
