import { z } from 'zod'

export const LIMITS = { itemsPerBoard: 5000, columnsPerBoard: 50, groupsPerBoard: 100, boardsPerWorkspace: 200, notes: 4000 }

const id = z.string().regex(/^[A-Za-z0-9_-]{8,64}$/)
const name = z.string().trim().min(1).max(200)
const position = z.string().regex(/^[A-Za-z0-9]{1,200}$/)
const removed = z.boolean()

export const createBoard = z.object({ id, template: z.string().max(40) })
export const updateBoard = z.object({ name, view: z.string().max(40), removed }).partial()

export const createColumn = z.object({ id, type: z.string().max(40), name, position })
export const updateColumn = z.object({ name, settings: z.unknown(), removed }).partial()

export const createGroup = z.object({ id, name, position })
export const updateGroup = z.object({ name }).partial()

export const createItem = z.object({ id, groupId: id, name, position })
export const updateItem = z.object({ name, groupId: id, position, notes: z.string().max(LIMITS.notes), removed }).partial()

export const setValue = z.object({ value: z.unknown() })

export type CreateBoard = z.infer<typeof createBoard>
export type UpdateBoard = z.infer<typeof updateBoard>
export type CreateColumn = z.infer<typeof createColumn>
export type UpdateColumn = z.infer<typeof updateColumn>
export type CreateGroup = z.infer<typeof createGroup>
export type UpdateGroup = z.infer<typeof updateGroup>
export type CreateItem = z.infer<typeof createItem>
export type UpdateItem = z.infer<typeof updateItem>
