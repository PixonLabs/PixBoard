import type { BoardData, BoardSummary, Column, Group, Item } from '../../../shared/types'
import { progressColumn } from '../../../blocks/columns/registry'

// Every change to a board, as a plain function from the old board to the new one.
type Change = (d: BoardData) => BoardData

const byPosition = <T extends { id: string; position: string }>(list: T[]) =>
  [...list].sort((a, b) => (a.position < b.position ? -1 : a.position > b.position ? 1 : a.id < b.id ? -1 : 1))
const edit = <T extends { id: string }>(list: T[], id: string, change: Partial<T>) => list.map((x) => (x.id === id ? { ...x, ...change } : x))
const without = <T extends { id: string }>(list: T[], id: string) => list.filter((x) => x.id !== id)

export const editBoard = (change: Partial<BoardData['board']>): Change => (d) => ({ ...d, board: { ...d.board, ...change } })
export const putColumn = (column: Column): Change => (d) => ({ ...d, columns: byPosition([...without(d.columns, column.id), column]) })
export const editColumn = (id: string, change: Partial<Column>): Change => (d) => ({ ...d, columns: edit(d.columns, id, change) })
export const dropColumn = (id: string): Change => (d) => ({ ...d, columns: without(d.columns, id) })
export const putGroup = (group: Group): Change => (d) => ({ ...d, groups: byPosition([...without(d.groups, group.id), group]) })
export const editGroup = (id: string, change: Partial<Group>): Change => (d) => ({ ...d, groups: edit(d.groups, id, change) })
export const dropGroup = (id: string): Change => (d) => ({ ...d, groups: without(d.groups, id) })
export const putItem = (item: Item): Change => (d) => ({ ...d, items: byPosition([...without(d.items, item.id), item]) })
export const editItem = (id: string, change: Partial<Item>): Change => (d) => ({ ...d, items: edit(d.items, id, change) })
export const dropItem = (id: string): Change => (d) => ({ ...d, items: without(d.items, id) })
export const setCell = (id: string, columnId: string, value: unknown): Change => (d) => ({
  ...d,
  items: d.items.map((i) => {
    if (i.id !== id) return i
    const { [columnId]: _, ...rest } = i.values
    return { ...i, values: value === null ? rest : { ...rest, [columnId]: value } }
  }),
})

/** The line for this board in the list of boards, so the squares there follow every edit. */
export function summarize(d: BoardData): BoardSummary {
  const column = progressColumn(d.columns)
  const ordered = d.groups.flatMap((g) => d.items.filter((i) => i.groupId === g.id))
  return { id: d.board.id, name: d.board.name, stateType: column?.type ?? null, stateSettings: column?.settings ?? null, apps: d.apps.map(({ id, name }) => ({ id, name })), states: ordered.map((i) => (column && i.values[column.id]) ?? null) }
}
