import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useMemo, useRef } from 'react'
import { findColumnType, progressColumn } from '../../../blocks/columns/registry'
import type { BoardActions } from '../../../blocks/views/contract'
import { positionAfter } from '../../../shared/position'
import type { BoardData, BoardSummary, Column } from '../../../shared/types'
import { api, ApiError } from '../../api'
import { useToast } from '../../ui/overlays'
import * as to from './changes'

export interface AllBoardActions extends BoardActions {
  renameBoard(name: string): void
  setView(view: string): void
  renameColumn(id: string, name: string): void
  removeColumn(column: Column): void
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
    const setValue = (itemId: string, columnId: string, value: unknown) => run(to.setCell(itemId, columnId, value), () => api.setValue(boardId, itemId, columnId, value))

    return {
      setValue,
      setSettings: (columnId, settings) => run(to.editColumn(columnId, { settings }), () => api.updateColumn(boardId, columnId, { settings })),

      addItem(groupId, name, values = {}) {
        const item = { id: id(), groupId, name, position: positionAfter(now().items) }
        run(to.putItem({ ...item, notes: '', values: {} }), () => api.addItem(boardId, item))
        for (const [columnId, value] of Object.entries(values)) setValue(item.id, columnId, value)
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
        run(to.dropItem(item.id), () => api.updateItem(boardId, item.id, { removed: true }))
        toast({ text: `${item.name} deleted`, undo: () => run(to.putItem(item), () => api.updateItem(boardId, item.id, { removed: false })) })
      },

      removeItems(list) {
        for (const item of list) run(to.dropItem(item.id), () => api.updateItem(boardId, item.id, { removed: true }))
        toast({ text: `${list.length} items deleted`, undo: () => list.forEach((item) => run(to.putItem(item), () => api.updateItem(boardId, item.id, { removed: false }))) })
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
