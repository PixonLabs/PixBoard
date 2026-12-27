// The draft of a mini app, and the copy of the board the preview plays on. Nothing here reaches a real board.
import { useMemo, useState } from 'react'
import { family, followed } from '../../../blocks/columns/family'
import { cleanValue, findColumnType, progressColumn } from '../../../blocks/columns/registry'
import type { Doubt } from '../../../blocks/pages/try-functions'
import type { Message } from '../../../shared/ai'
import type { AnyApp } from '../../../shared/mini-app'
import { positionAfter } from '../../../shared/position'
import type { BoardData, Column, Item } from '../../../shared/types'
import { useToast } from '../../ui/overlays'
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
  /** What each step did. Older saved chats do not have it. */
  card?: { data: string; functions?: string; page: string }
  /** The draft as it was before this answer, so it can be undone. `samples`: the items answers had added, made up or not. */
  before?: { app: AnyApp | null; columns: Column[]; samples: Item[]; doubts?: Doubt[] }
}

export interface Saved {
  name: string
  app: AnyApp | null
  columns: Column[]
  /** Items of the preview that are not on a real board yet. */
  items: Item[]
  chat: Said[]
  /** The ids the board and the app will get. */
  boardId: string
  appId: string
  /** Examples the code does not agree with, until the person says which is right. */
  doubts?: Doubt[]
  /** The addresses agreed to while building. Keep asks again for the board. */
  allowed?: string[]
}

/** What the first step did to the table, while the pages are written. The person's edits go in here too. */
export interface Pending {
  columns: Column[]
  added: Item[]
  gone: string[]
}

export const GROUP = 'preview-group'

const isSample = (i: Item) => i.id.startsWith('sample-')
const isGiven = (i: Item) => i.id.startsWith('given-')
/** Put there by an answer, not typed by hand. */
export const fromAnswer = (i: Item) => isSample(i) || isGiven(i)

/** The id on a real board: the same each time Keep is sent. */
const real = (id: string) => id.replace(/^(sample|given)-/, '')

/**
 * What goes to the board on Keep. A new board takes the person's own items and the samples they put them in,
 * an existing one only the items from their messages. `given`: they ticked those.
 */
export function keptItems(columns: Column[], items: Item[], newBoard = true, given = true): Item[] {
  const found = family(columns, items)
  const mine = items.filter((i) => !isSample(i) && (isGiven(i) ? given : newBoard))
  const kept = new Set([...mine, ...mine.flatMap((i) => found?.above(i) ?? []).filter(isSample)])
  return items
    .filter((i) => kept.has(i))
    .map((i) => {
      // A value that no longer fits, after its column or option went, is left out.
      const values = Object.fromEntries(columns.flatMap((c) => (cleanValue(c, i.values[c.id]) === undefined ? [] : [[c.id, i.values[c.id]]])))
      const parent = found?.parentOf(i)?.id
      if (parent) values[found!.column.id] = { type: found!.typeOf(i)!.id, parent: real(parent) }
      return { ...i, id: real(i.id), values }
    })
}

/** A draft stays on this device until it is kept or thrown away. */
export function useDraft(key: string, start: () => Saved, board?: BoardData, pending?: Pending, editPending: (change: (p: Pending) => Pending) => void = () => {}) {
  const toast = useToast()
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
  const shown: BoardData = {
    board: { id: saved.boardId, name: saved.name, view: 'table' },
    columns: saved.columns,
    groups: board?.groups.length ? board.groups : [{ id: GROUP, name: 'Items', position: 'a0' }],
    items: [...copy, ...saved.items],
    apps: [],
  }
  // The table while pages are still being written: what the first step did, on top.
  const data: BoardData = pending ? { ...shown, columns: pending.columns, items: [...shown.items.filter((i) => !pending.gone.includes(i.id)), ...pending.added] } : shown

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
      editPending((p) => ({ ...p, added: change({ ...data, items: p.added }).items }))
    }
    const columns = (change: (d: BoardData) => BoardData) => {
      update((s) => ({ ...s, columns: change({ ...data, columns: s.columns }).columns }))
      editPending((p) => ({ ...p, columns: change({ ...data, columns: p.columns }).columns }))
    }
    const find = (id: string) => data.items.find((i) => i.id === id)
    const remove = (list: Item[]) => {
      const ids = new Set(list.map((i) => i.id))
      setGone((before) => [...list.map((item) => ({ item, real: copy.some((c) => c.id === item.id) })), ...before])
      setCopy((all) => all.filter((i) => !ids.has(i.id)))
      update((s) => ({ ...s, items: s.items.filter((i) => !ids.has(i.id)) }))
      editPending((p) => ({ ...p, added: p.added.filter((i) => !ids.has(i.id)) }))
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
      applyChanges(changes, title, quiet) {
        const real = new Set(copy.map((i) => i.id))
        const { count, undo } = to.applyAll(data, changes, {
          set: (id, column, value) => items(to.setCell(id, column, value)),
          rename: (id, name) => items(to.editItem(id, { name })),
          add: (item) => update((s) => ({ ...s, items: [...s.items, item] })),
          remove: (item) => remove([item]),
          restore(item) {
            setGone((list) => list.filter((g) => g.item.id !== item.id))
            if (real.has(item.id)) setCopy((list) => [...list, item])
            else update((s) => ({ ...s, items: [...s.items, item] }))
          },
        })
        if (count || !quiet) toast({ text: to.changedWords(title, count), undo: count ? undo : undefined })
      },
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
  }, [saved, copy, gone, pending])

  /** The draft and what its preview pages saved. */
  const forget = () => {
    for (const name of [key, `page:draft-${saved.appId}`, `opening:draft-${saved.appId}`]) localStorage.removeItem(name)
  }

  // `preview` is what the app shows, `data` what the table does.
  return { saved, data, preview: shown, actions, update, forget }
}
