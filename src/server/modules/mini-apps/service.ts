import { checkApp } from '../../../blocks/parts/check'
import { cleanValue, findColumnType } from '../../../blocks/columns/registry'
import { LIMITS, type KeepApp, type UpdateApp } from '../../../shared/api'
import type { Column } from '../../../shared/types'
import type { Db } from '../../platform/db'
import { badRequest, notFound } from '../../platform/http'
import type { Boards } from '../boards/index'
import type { Workspaces } from '../workspaces/index'
import { miniAppsRepo } from './repo'

export function miniAppsService(db: Db, workspaces: Workspaces, boards: Boards) {
  const repo = miniAppsRepo(db)

  async function mayEdit(userId: string, boardId: string) {
    const role = await boards.roleOn(userId, boardId)
    if (!role || role === 'viewer') throw notFound('Board')
  }

  /** The columns the board will have, each with checked settings. */
  function columnsAfter(now: Column[], input: KeepApp): { puts: Column[]; all: Column[] } {
    const puts = input.columns.map((c) => {
      const type = findColumnType(c.type)
      const before = now.find((x) => x.id === c.id)
      const settings = type?.settings.safeParse(c.settings)
      if (!type || !settings?.success || (before && before.type !== c.type)) throw badRequest(`The column "${c.name}" is not valid`)
      return { ...c, settings: settings.data }
    })
    const gone = new Set([...input.removed, ...puts.map((c) => c.id)])
    const all = [...now.filter((c) => !gone.has(c.id)), ...puts]
    if (all.length > LIMITS.columnsPerBoard) throw badRequest(`A board holds up to ${LIMITS.columnsPerBoard} columns`)
    return { puts, all }
  }

  return {
    async keep(userId: string, input: KeepApp) {
      // Sending the same request twice finds the board already made.
      const exists = await repo.workspaceOf(input.boardId)
      const fresh = !exists && input.newBoard !== undefined
      if (!fresh) await mayEdit(userId, input.boardId)
      const { puts, all } = columnsAfter(fresh ? [] : await repo.columnsOf(input.boardId), input)
      const { app, errors } = checkApp(input.app.definition, all)
      if (!app) throw badRequest(errors[0]!)
      // The builder sends what the person agreed to add: never what was only tried out on a real board's copy.
      const items = input.items
      for (const item of items) {
        for (const [columnId, value] of Object.entries(item.values)) {
          const column = all.find((c) => c.id === columnId)
          if (!column || cleanValue(column, value) === undefined) throw badRequest(`"${item.name}" has a value that does not fit`)
        }
      }
      const workspaceId = fresh ? await workspaces.personal(userId) : ''
      const failed = await repo.keep({ ...input, app: { ...input.app, definition: app }, columns: puts, items, fresh, workspaceId })
      if (failed === 'taken') throw badRequest('This id is taken')
      if (failed === 'full') throw badRequest(`A board holds up to ${LIMITS.itemsPerBoard} items`)
    },

    async update(userId: string, id: string, { removed, name }: UpdateApp) {
      const boardId = await repo.boardOf(id)
      if (!boardId) throw notFound('App')
      await mayEdit(userId, boardId)
      await repo.update(id, { ...(name ? { name } : {}), ...(removed === undefined ? {} : { removedAt: removed ? new Date() : null }) })
    },
  }
}
export type MiniApps = ReturnType<typeof miniAppsService>
