import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useMemo, useRef } from 'react'
import { family, followed } from '../../../blocks/columns/family'
import { findColumnType, progressColumn } from '../../../blocks/columns/registry'
import type { BoardActions } from '../../../blocks/views/contract'
import { positionAfter } from '../../../shared/position'
import type { BoardData, BoardSummary, Item } from '../../../shared/types'
import { api, ApiError } from '../../api'
import { useToast } from '../../ui/overlays'
import * as to from './changes'

export interface AllBoardActions extends BoardActions {
  renameBoard(name: string): void
  setView(view: string): void
  saveNotes(itemId: string, notes: string): void
  moveItem(itemId: string, groupId: string): void
}

/** One board: its data, and every way to change it. Edits show at once and are sent in order. */
export function useBoard(boardId: string) {
  const client = useQueryClient()
  const toast = useToast()
  const key = useMemo(() => ['board', boardId], [boardId])
  const query = useQuery({ queryKey: key, queryFn: () => api.board(boardId) })

  const refused = useRef(false)
  const { mutate } = useMutation({
    mutationKey: key,
    scope: { id: boardId },
    mutationFn: (send: () => Promise<unknown>) => send(),
    onError: (error) => {
      refused.current = true
      toast({ text: error instanceof ApiError ? `Not saved: ${error.message}` : 'Not saved. Check your connection and try again.' })
    },
    onSettled: () => {
      // After a refused edit, show what the server really has, once nothing else is on its way.
      if (!refused.current || client.isMutating({ mutationKey: key }) > 1) return
      refused.current = false
      void client.invalidateQueries({ queryKey: key })
      void client.invalidateQueries({ queryKey: ['boards'] })
    },
  })

  const actions = useMemo<AllBoardActions>(() => {
    const now = () => client.getQueryData<BoardData>(key)!
    const run = (change: (d: BoardData) => BoardData, send: () => Promise<unknown>) => {
      void client.cancelQueries({ queryKey: key })
      const before = now()
      if (before) {
        const next = change(before)
        client.setQueryData(key, next)
        client.setQueryData<BoardSummary[]>(['boards'], (list) => list?.map((b) => (b.id === boardId ? to.summarize(next) : b)))
      }
      mutate(send)
    }
    const id = () => crypto.randomUUID()
    const put = (itemId: string, columnId: string, value: unknown) => run(to.setCell(itemId, columnId, value), () => api.setValue(boardId, itemId, columnId, value))
    const setValue = (itemId: string, columnId: string, value: unknown) => {
      const d = now()
      // Worked out from the board as it was before this change.
      const more = d ? followed(d.columns, d.items, itemId, columnId, value) : []
      put(itemId, columnId, value)
      for (const [id, v] of more) put(id, columnId, v)
    }
    const removeItems = (list: Item[]) => {
      for (const item of list) run(to.dropItem(item.id), () => api.updateItem(boardId, item.id, { removed: true }))
      toast({ text: `${list.length} items deleted`, undo: () => list.forEach((item) => run(to.putItem(item), () => api.updateItem(boardId, item.id, { removed: false }))) })
    }

    return {
      setValue,
      setSettings: (columnId, settings) => run(to.editColumn(columnId, { settings }), () => api.updateColumn(boardId, columnId, { settings })),

      addItem(groupId, name, values = {}) {
        const item = { id: id(), groupId, name, position: positionAfter(now().items) }
        run(to.putItem({ ...item, notes: '', values: {} }), () => api.addItem(boardId, item))
        for (const [columnId, value] of Object.entries(values)) put(item.id, columnId, value)
        return item.id
      },
      renameItem: (itemId, name) => run(to.editItem(itemId, { name }), () => api.updateItem(boardId, itemId, { name })),
      saveNotes: (itemId, notes) => now().items.some((i) => i.id === itemId) && run(to.editItem(itemId, { notes }), () => api.updateItem(boardId, itemId, { notes })),
      moveItem(itemId, groupId) {
        const change = { groupId, position: positionAfter(now().items) }
        run((d) => to.putItem({ ...d.items.find((i) => i.id === itemId)!, ...change })(d), () => api.updateItem(boardId, itemId, change))
      },
      tapSquare(item) {
        const column = progressColumn(now().columns)
        if (column) setValue(item.id, column.id, findColumnType(column.type)!.progress!.next(item.values[column.id] ?? null, column.settings))
      },
      removeItem(item) {
        const d = now()
        const inside = (d && family(d.columns, d.items)?.inside(item)) ?? []
        if (inside.length) return removeItems([item, ...inside])
        run(to.dropItem(item.id), () => api.updateItem(boardId, item.id, { removed: true }))
        toast({ text: `${item.name} deleted`, undo: () => run(to.putItem(item), () => api.updateItem(boardId, item.id, { removed: false })) })
      },

      removeItems,
      applyChanges(changes, title, quiet) {
        const d = now()
        if (!d) return
        const drop = (item: Item) => run(to.dropItem(item.id), () => api.updateItem(boardId, item.id, { removed: true }))
        const bring = (item: Item) => run(to.putItem(item), () => api.updateItem(boardId, item.id, { removed: false }))
        const { count, undo } = to.applyAll(d, changes, {
          set: put,
          rename: (itemId, name) => run(to.editItem(itemId, { name }), () => api.updateItem(boardId, itemId, { name })),
          add({ values, notes, ...item }) {
            run(to.putItem({ ...item, notes, values: {} }), () => api.addItem(boardId, item))
            for (const [columnId, value] of Object.entries(values)) put(item.id, columnId, value)
          },
          remove: drop,
          restore: bring,
        })
        if (count || !quiet) toast({ text: to.changedWords(title, count), undo: count ? undo : undefined })
      },
      trash: () => api.trash(boardId),
      restore: (item) => run(to.putItem(item), () => api.updateItem(boardId, item.id, { removed: false })),
      purge: (ids) => api.purge(boardId, { ids }),

      addColumn(typeId) {
        const type = findColumnType(typeId)!
        const column = { id: id(), type: typeId, name: type.name, position: positionAfter(now().columns) }
        run(to.putColumn({ ...column, settings: type.defaultSettings }), () => api.addColumn(boardId, column))
      },
      renameColumn: (columnId, name) => run(to.editColumn(columnId, { name }), () => api.updateColumn(boardId, columnId, { name })),
      removeColumn(column) {
        run(to.dropColumn(column.id), () => api.updateColumn(boardId, column.id, { removed: true }))
        toast({ text: `${column.name} column removed`, undo: () => run(to.putColumn(column), () => api.updateColumn(boardId, column.id, { removed: false })) })
      },

      addGroup(name) {
        const group = { id: id(), name, position: positionAfter(now().groups) }
        run(to.putGroup(group), () => api.addGroup(boardId, group))
      },
      renameGroup: (groupId, name) => run(to.editGroup(groupId, { name }), () => api.renameGroup(boardId, groupId, name)),
      removeGroup: (groupId) => run(to.dropGroup(groupId), () => api.removeGroup(boardId, groupId)),

      renameBoard: (name) => run(to.editBoard({ name }), () => api.updateBoard(boardId, { name })),
      setView: (view) => run(to.editBoard({ view }), () => api.updateBoard(boardId, { view })),
    }
  }, [boardId, client, key, mutate, toast])

  return { query, actions }
}
