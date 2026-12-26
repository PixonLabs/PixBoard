import type { Part, PartOf } from '../../shared/mini-app'
import type { BoardData, Item } from '../../shared/types'
import type { BoardActions } from '../views/contract'

/** What every part on a screen gets. */
export interface Screen {
  data: BoardData
  /** The items to show, already narrowed by the search. */
  items: Item[]
  actions: BoardActions
  onOpen(itemId: string): void
  onScreen(screenId: string): void
  query: string
  setQuery(text: string): void
  /** What a lane part groups by, after a switcher. */
  groupBy: Record<string, string>
  setGroupBy(partId: string, columnId: string): void
  /** The chosen lanes of each filtered column. */
  filters: Record<string, string[]>
  setFilters(next: Record<string, string[]>): void
  /** What a lane part leaves out: `lane:<id>` and `field:<columnId>`. */
  hidden: Record<string, string[]>
  setHidden(partId: string, keys: string[]): void
  part(id: string): Part | undefined
}

export type PartProps<T extends Part['type']> = Screen & { spec: PartOf<T> }
