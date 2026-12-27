import { findColumnType, progressTypes } from '../../../blocks/columns/registry'
import { templates } from '../../../blocks/templates/registry'
import { LIMITS, type CreateBoard, type CreateColumn, type CreateGroup, type UpdateBoard, type UpdateColumn } from '../../../shared/api'
import { firstPositions } from '../../../shared/position'
import type { BoardFile } from '../../../shared/board-file'
import type { Db } from '../../platform/db'
import { badRequest, notFound } from '../../platform/http'
import type { Role, Workspaces } from '../workspaces/index'
import { boardRows } from './import'
import { boardsRepo } from './repo'

const removedAt = (removed: boolean | undefined) => (removed === undefined ? {} : { removedAt: removed ? new Date() : null })

export function boardsService(db: Db, workspaces: Workspaces) {
  const repo = boardsRepo(db)
  async function roomFor(userId: string): Promise<string> {
    const workspaceId = await workspaces.personal(userId)
    if ((await repo.countIn(workspaceId)) >= LIMITS.boardsPerWorkspace) throw badRequest(`A workspace holds up to ${LIMITS.boardsPerWorkspace} boards`)
    return workspaceId
  }
  return {
    async roleOn(userId: string, boardId: string): Promise<Role | undefined> {
      const workspaceId = await repo.workspaceOf(boardId)
      return workspaceId ? workspaces.roleIn(userId, workspaceId) : undefined
    },

    list: (userId: string) => repo.list(userId, progressTypes),

    async loadJson(boardId: string): Promise<string> {
      const json = await repo.loadJson(boardId)
      if (!json) throw notFound('Board')
      return json
    },

    async create(userId: string, input: CreateBoard): Promise<string> {
      const template = templates.find((t) => t.id === input.template)
      if (!template) throw badRequest('There is no such template')
      const workspaceId = await roomFor(userId)
      const columnAt = firstPositions(template.columns.length)
      const groupAt = firstPositions(template.groups.length)
      const made = await repo.create({
        board: { id: input.id, workspaceId, name: template.boardName, view: template.view },
        columns: template.columns.map((c, i) => ({
          id: crypto.randomUUID(),
          type: c.type,
          name: c.name,
          settings: c.settings ?? findColumnType(c.type)!.defaultSettings,
          position: columnAt[i]!,
        })),
        groups: template.groups.map((name, i) => ({ id: crypto.randomUUID(), name, position: groupAt[i]! })),
      })
      if (!made) throw badRequest('This id is taken')
      return (await repo.loadJson(input.id))!
    },

    /** A board from a file, as a new one. */
    async importFile(userId: string, file: BoardFile): Promise<string> {
      const { name, view, ...rows } = boardRows(file)
      const id = crypto.randomUUID()
      await repo.create({ board: { id, workspaceId: await roomFor(userId), name, view }, ...rows })
      return (await repo.loadJson(id))!
    },

    async update(boardId: string, { removed, ...change }: UpdateBoard) {
      const all = { ...change, ...removedAt(removed) }
      if (Object.keys(all).length) await repo.update(boardId, all)
    },

    findColumn: repo.findColumn,
    hasGroup: repo.hasGroup,

    async addColumn(boardId: string, input: CreateColumn) {
      const type = findColumnType(input.type)
      if (!type) throw badRequest('There is no such column type')
      if ((await repo.countColumns(boardId)) >= LIMITS.columnsPerBoard) throw badRequest(`A board holds up to ${LIMITS.columnsPerBoard} columns`)
      if (!(await repo.createColumn(boardId, { ...input, settings: type.defaultSettings }))) throw badRequest('This id is taken')
    },
    async updateColumn(boardId: string, id: string, { removed, settings, ...change }: UpdateColumn) {
      const column = await repo.findColumn(boardId, id)
      if (!column) throw notFound('Column')
      const all: Parameters<typeof repo.updateColumn>[2] = { ...change, ...removedAt(removed) }
      if (settings !== undefined) {
        const parsed = findColumnType(column.type)?.settings.safeParse(settings)
        if (!parsed?.success) throw badRequest('These settings do not fit the column')
        all.settings = parsed.data
      }
      if (Object.keys(all).length) await repo.updateColumn(boardId, id, all)
    },

    async addGroup(boardId: string, input: CreateGroup) {
      if ((await repo.countGroups(boardId)) >= LIMITS.groupsPerBoard) throw badRequest(`A board holds up to ${LIMITS.groupsPerBoard} groups`)
      if (!(await repo.createGroup(boardId, input))) throw badRequest('This id is taken')
    },
    async renameGroup(boardId: string, id: string, name: string | undefined) {
      if (name && !(await repo.renameGroup(boardId, id, name))) throw notFound('Group')
    },
    async removeGroup(boardId: string, id: string) {
      if (!(await repo.hasGroup(boardId, id))) throw notFound('Group')
      if (!(await repo.removeEmptyGroup(boardId, id))) throw badRequest('Only an empty group can be removed')
    },
  }
}
export type Boards = ReturnType<typeof boardsService>
