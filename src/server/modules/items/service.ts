import { cleanValue } from '../../../blocks/columns/registry'
import { LIMITS, type CreateItem, type UpdateItem } from '../../../shared/api'
import type { Db } from '../../platform/db'
import { badRequest, notFound } from '../../platform/http'
import type { Boards } from '../boards/index'
import { itemsRepo } from './repo'

export function itemsService(db: Db, boards: Boards) {
  const repo = itemsRepo(db)
  const checkGroup = async (boardId: string, groupId: string) => {
    if (!(await boards.hasGroup(boardId, groupId))) throw notFound('Group')
  }
  return {
    async create(boardId: string, input: CreateItem) {
      await checkGroup(boardId, input.groupId)
      if ((await repo.countIn(boardId)) >= LIMITS.itemsPerBoard) throw badRequest(`A board holds up to ${LIMITS.itemsPerBoard} items`)
      if (!(await repo.create(boardId, input))) throw badRequest('This id is taken')
    },
    async update(boardId: string, id: string, { removed, ...change }: UpdateItem) {
      if (change.groupId) await checkGroup(boardId, change.groupId)
      const all = { ...change, ...(removed === undefined ? {} : { removedAt: removed ? new Date() : null }) }
      if (Object.keys(all).length && !(await repo.update(boardId, id, all))) throw notFound('Item')
    },
    trash: (boardId: string) => repo.trash(boardId),
    purge: (boardId: string, ids: string[]) => repo.purge(boardId, ids),
    async setValue(boardId: string, id: string, columnId: string, value: unknown) {
      const column = await boards.findColumn(boardId, columnId)
      if (!column) throw notFound('Column')
      let clean: unknown = null
      if (value !== null && value !== undefined) {
        clean = cleanValue(column, value)
        if (clean === undefined) throw badRequest('This value does not fit the column')
      }
      if (!(await repo.setValue(boardId, id, columnId, clean))) throw notFound('Item')
    },
  }
}
export type Items = ReturnType<typeof itemsService>
