// One board as a JSON file, to carry it between devices and to make boards outside the app.
// Ids only tie the file together: an import gives everything new ones. The order of a list is the order on the board.
import { z } from 'zod'
import { LIMITS } from './api'
import { miniApp } from './mini-app'
import type { BoardData } from './types'

const id = z.string().min(1).max(64)
const name = z.string().trim().min(1).max(200)

export const boardFile = z.object({
  pixboard: z.literal(1),
  board: z.object({ name, view: z.string().max(80).default('table') }),
  columns: z.array(z.object({ id, type: z.string().max(40), name, settings: z.unknown().optional() })).max(LIMITS.columnsPerBoard),
  groups: z.array(z.object({ id, name })).max(LIMITS.groupsPerBoard).default([]),
  items: z
    .array(z.object({ id: id.optional(), groupId: id.optional(), name, notes: z.string().max(LIMITS.notes).default(''), values: z.record(z.string(), z.unknown()).default({}) }))
    .max(LIMITS.itemsPerBoard)
    .default([]),
  apps: z.array(z.object({ id, name: name.max(80), definition: miniApp })).max(20).default([]),
})
export type BoardFile = z.infer<typeof boardFile>

export const BOARD_FILE_SIZE = 5 * 1024 * 1024

/** Refused here, before anything is sent, so a wrong file gets plain words. */
export function readBoardFile(text: string): BoardFile {
  let data: unknown
  try {
    data = JSON.parse(text)
  } catch {
    data = undefined
  }
  const read = boardFile.safeParse(data)
  if (!read.success) throw new Error('This file is not a PixBoard board. Nothing was changed.')
  return read.data
}

export function writeBoardFile({ board, columns, groups, items, apps }: BoardData): string {
  const has = new Set(columns.map((c) => c.id))
  return JSON.stringify(
    {
      pixboard: 1,
      board: { name: board.name, view: board.view },
      columns: columns.map(({ id, type, name, settings }) => ({ id, type, name, settings })),
      groups: groups.map(({ id, name }) => ({ id, name })),
      // A removed column leaves its cells behind. They stay here.
      items: items.map(({ id, groupId, name, notes, values }) => ({ id, groupId, name, notes, values: Object.fromEntries(Object.entries(values).filter(([c]) => has.has(c))) })),
      apps: apps.map(({ id, name, definition }) => ({ id, name, definition })),
    },
    null,
    2,
  )
}
