// The draft of a mini app, and the copy of the board the preview plays on. Nothing here reaches a real board.
import { useMemo, useState } from 'react'
import { family, followed } from '../../../blocks/columns/family'
import { findColumnType, progressColumn } from '../../../blocks/columns/registry'
import type { Message } from '../../../shared/ai'
import type { MiniApp } from '../../../shared/mini-app'
import { positionAfter } from '../../../shared/position'
import type { BoardData, Column, Item } from '../../../shared/types'
import * as to from '../board/changes'
import type { AllBoardActions } from '../board/use-board'

export interface Step {
  /** Seconds since the message was sent. */
  at: number
  text: string
}

export interface Said extends Message {
  /** The words this message replies to. */
  replyTo?: string
  /** What it took to get this answer. */
  steps?: Step[]
  took?: number
  /** What this answer really changed. Older saved chats do not have it. */
  changed?: string[]
  /** What the person thought of this answer. */
  rating?: 'good' | 'bad'
  /** The id under which this rating is remembered for other apps. */
  lesson?: string
  /** This message reviews an earlier answer as not right. */
  review?: { asked: string; answered: string; changed?: string[]; wanted?: string; lesson?: string }
  /** The draft as it was before this answer, so it can be undone. */
  before?: { app: MiniApp | null; columns: Column[]; samples: Item[] }
}

export interface Saved {
  name: string
  app: MiniApp | null
  columns: Column[]
  /** Items of the preview that are not on a real board yet. Only kept for a new board. */
  items: Item[]
  chat: Said[]
  /** The ids the board and the app will get. */
  boardId: string
  appId: string
}

export const GROUP = 'preview-group'

const isSample = (i: Item) => i.id.startsWith('sample-')

/** What a new board starts with: the person's own items, and the samples they put them in, under ids that no longer say "sample". */
export function keptItems(columns: Column[], items: Item[]): Item[] {
  const found = family(columns, items)
  const ids = new Map(items.filter((i) => !isSample(i)).flatMap((i) => found?.above(i) ?? []).filter(isSample).map((i) => [i.id, crypto.randomUUID() as string]))
  return items.flatMap((i) => {
    if (isSample(i) && !ids.has(i.id)) return []
    const parent = ids.get(found?.parentOf(i)?.id ?? '')
    return [{ ...i, id: ids.get(i.id) ?? i.id, values: parent ? { ...i.values, [found!.column.id]: { type: found!.typeOf(i)!.id, parent } } : i.values }]
  })
}

/** A draft stays on this device until it is kept or thrown away. */
export function useDraft(key: string, start: () => Saved, board?: BoardData) {
  const [saved, setSaved] = useState<Saved>(() => {
    try {
      const found = localStorage.getItem(key)
      if (found) return JSON.parse(found) as Saved
    } catch {}
    return start()
  })
  // The real items, copied once, so trying things out changes nothing.
  const [copy, setCopy] = useState(() => (board ? board.items : []))
  // What was deleted while trying the preview.
  const [gone, setGone] = useState<{ item: Item; real: boolean }[]>([])
  const data: BoardData = {
    board: { id: saved.boardId, name: saved.name, view: 'table' },
    columns: saved.columns,
    groups: board?.groups.length ? board.groups : [{ id: GROUP, name: 'Items', position: 'a0' }],
    items: [...copy, ...saved.items],
    apps: [],
  }

  const update = (change: (s: Saved) => Saved) =>
    setSaved((s) => {
      const next = change(s)
      try {
        localStorage.setItem(key, JSON.stringify(next))
      } catch (error) {
        console.error(error)
      }
      return next
    })

  const actions = useMemo<AllBoardActions>(() => {
    // A change goes to whichever of the two lists holds the item.
    const items = (change: (d: BoardData) => BoardData) => {
      setCopy((list) => change({ ...data, items: list }).items)
      update((s) => ({ ...s, items: change({ ...data, items: s.items }).items }))
    }
    const columns = (change: (d: BoardData) => BoardData) => update((s) => ({ ...s, columns: change({ ...data, columns: s.columns }).columns }))
    const find = (id: string) => data.items.find((i) => i.id === id)
    const remove = (list: Item[]) => {
      const ids = new Set(list.map((i) => i.id))
      setGone((before) => [...list.map((item) => ({ item, real: copy.some((c) => c.id === item.id) })), ...before])
      setCopy((all) => all.filter((i) => !ids.has(i.id)))
      update((s) => ({ ...s, items: s.items.filter((i) => !ids.has(i.id)) }))
    }
    const setValue = (itemId: string, columnId: string, value: unknown) => {
      const more = followed(data.columns, data.items, itemId, columnId, value)
      items(to.setCell(itemId, columnId, value))
      for (const [id, v] of more) items(to.setCell(id, columnId, v))
    }
    return {
      setValue,
      setSettings: (id, settings) => columns(to.editColumn(id, { settings })),
      addItem(groupId, name, values = {}) {
        const item: Item = { id: crypto.randomUUID(), groupId, name, notes: '', position: positionAfter(data.items), values }
        update((s) => ({ ...s, items: [...s.items, item] }))
        return item.id
      },
      renameItem: (id, name) => items(to.editItem(id, { name })),
      saveNotes: (id, notes) => items(to.editItem(id, { notes })),
      moveItem: (id, groupId) => items(to.editItem(id, { groupId })),
      removeItem: (item) => remove([item, ...(family(data.columns, data.items)?.inside(item) ?? [])]),
      removeItems: remove,
      trash: async () => gone.map((g) => g.item),
      restore(item) {
        const found = gone.find((g) => g.item.id === item.id)
        if (!found) return
        setGone((list) => list.filter((g) => g !== found))
        if (found.real) setCopy((list) => [...list, item])
        else update((s) => ({ ...s, items: [...s.items, item] }))
      },
      purge: async (ids) => setGone((list) => list.filter((g) => !ids.includes(g.item.id))),
      tapSquare(item) {
        const column = progressColumn(data.columns)
        if (column) setValue(item.id, column.id, findColumnType(column.type)!.progress!.next(find(item.id)?.values[column.id] ?? null, column.settings))
      },
      renameBoard: () => {},
      setView: () => {},
      renameColumn: (id, name) => columns(to.editColumn(id, { name })),
      removeColumn: (column) => columns(to.dropColumn(column.id)),
      addColumn: () => {},
      addGroup: () => {},
      renameGroup: () => {},
      removeGroup: () => {},
    }
    // The actions read the draft as it is now, so they are made again when it changes.
  }, [saved, copy, gone])

  return { saved, data, actions, update, forget: () => localStorage.removeItem(key) }
}
