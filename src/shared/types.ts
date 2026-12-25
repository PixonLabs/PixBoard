import type { SavedApp } from './mini-app'

/** Where an item stands. Every item shows as one square in this color. */
export type Progress = 'todo' | 'doing' | 'stuck' | 'done'

export interface Column {
  id: string
  type: string
  name: string
  settings: unknown
  position: string
}

export interface Group {
  id: string
  name: string
  position: string
}

export interface Item {
  id: string
  groupId: string
  name: string
  notes: string
  position: string
  /** Cell values, keyed by column id. A missing key means an empty cell. */
  values: Record<string, unknown>
}

export interface BoardData {
  board: { id: string; name: string; view: string }
  columns: Column[]
  groups: Group[]
  items: Item[]
  apps: SavedApp[]
}

/** One board in the list. `states` holds the raw value of the column that tracks progress. */
export interface BoardSummary {
  id: string
  name: string
  stateType: string | null
  stateSettings: unknown
  states: unknown[]
  apps: { id: string; name: string }[]
}

export interface AppConfig {
  google: boolean
  localSignIn: boolean
}
