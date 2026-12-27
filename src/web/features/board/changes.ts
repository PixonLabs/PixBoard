import type { Change as Asked } from '../../../blocks/views/contract'
import { family, followed } from '../../../blocks/columns/family'
import { positionAfter } from '../../../shared/position'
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

/** How a board does the single steps of a function's changes. */
export interface Steps {
  set(itemId: string, columnId: string, value: unknown): void
  rename(itemId: string, name: string): void
  add(item: Item): void
  remove(item: Item): void
  restore(item: Item): void
}

/** Does a function's changes on the board as it is, and gives how many did something and how to take them all back. */
export function applyAll(data: BoardData, asked: Asked[], on: Steps): { count: number; undo(): void } {
  let d = data
  const back: (() => void)[] = []
  let count = 0
  const set = (id: string, column: string, value: unknown) => {
    const old = d.items.find((i) => i.id === id)?.values[column] ?? null
    if (JSON.stringify(old) === JSON.stringify(value)) return false
    d = setCell(id, column, value)(d)
    on.set(id, column, value)
    back.push(() => on.set(id, column, old))
    return true
  }
  for (const c of asked) {
    if (c.do === 'add') {
      const group = d.groups[0]
      if (!group) continue
      const item: Item = { id: crypto.randomUUID(), groupId: group.id, name: c.name, notes: '', position: positionAfter(d.items), values: c.values }
      d = { ...d, items: [...d.items, item] }
      on.add(item)
      back.push(() => on.remove(item))
      count++
      continue
    }
    const item = d.items.find((i) => i.id === c.item)
    // Gone since the function ran.
    if (!item) continue
    if (c.do === 'set') {
      const more = followed(d.columns, d.items, c.item, c.column, c.value)
      if (!set(c.item, c.column, c.value)) continue
      for (const [id, value] of more) set(id, c.column, value)
    } else if (c.do === 'rename') {
      if (item.name === c.name) continue
      d = editItem(c.item, { name: c.name })(d)
      on.rename(c.item, c.name)
      back.push(() => on.rename(c.item, item.name))
    } else {
      // What is inside goes too.
      for (const gone of [item, ...(family(d.columns, d.items)?.inside(item) ?? [])]) {
        d = dropItem(gone.id)(d)
        on.remove(gone)
        back.push(() => on.restore(gone))
      }
    }
    count++
  }
  return { count, undo: () => back.reverse().forEach((step) => step()) }
}

/** The words of the one message after a function's changes. */
export const changedWords = (title: string, count: number) => `${title}: ${count ? `${count} ${count === 1 ? 'change' : 'changes'}` : 'nothing to change'}`
