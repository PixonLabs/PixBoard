import type { BoardData, BoardSummary, AppConfig, Item } from '../shared/types'
import type { CreateBoard, CreateColumn, CreateGroup, CreateItem, KeepApp, PurgeItems, UpdateApp, UpdateBoard, UpdateColumn, UpdateItem } from '../shared/api'
import { note } from './debug/log'
import { send } from './platform/server'

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message)
  }
}

async function request(method: string, path: string, body?: string): Promise<Response> {
  const started = performance.now()
  const res = await send(method, `/api/v1${path}`, body)
  note('request', method, path, res.status, `${Math.round(performance.now() - started)} ms`)
  if (!res.ok) {
    const { error } = (await res.json().catch(() => ({}))) as { error?: string }
    throw new ApiError(res.status, error ?? 'The server did not answer')
  }
  return res
}

async function call<T = void>(method: string, path: string, body?: unknown): Promise<T> {
  const res = await request(method, path, body === undefined ? undefined : JSON.stringify(body))
  return (res.status === 204 ? undefined : await res.json()) as T
}

/** Every request the app makes. */
export const api = {
  config: () => call<AppConfig>('GET', '/config'),
  boards: () => call<BoardSummary[]>('GET', '/boards'),
  createBoard: (body: CreateBoard) => call<BoardData>('POST', '/boards', body),
  /** The text of a board file. */
  importBoard: async (file: string) => (await (await request('POST', '/import', file)).json()) as BoardData,
  board: (id: string) => call<BoardData>('GET', `/boards/${id}`),
  keepApp: (body: KeepApp) => call('POST', '/apps', body),
  updateApp: (id: string, body: UpdateApp) => call('PATCH', `/apps/${id}`, body),
  updateBoard: (id: string, body: UpdateBoard) => call('PATCH', `/boards/${id}`, body),
  addColumn: (board: string, body: CreateColumn) => call('POST', `/boards/${board}/columns`, body),
  updateColumn: (board: string, id: string, body: UpdateColumn) => call('PATCH', `/boards/${board}/columns/${id}`, body),
  addGroup: (board: string, body: CreateGroup) => call('POST', `/boards/${board}/groups`, body),
  renameGroup: (board: string, id: string, name: string) => call('PATCH', `/boards/${board}/groups/${id}`, { name }),
  removeGroup: (board: string, id: string) => call('DELETE', `/boards/${board}/groups/${id}`, {}),
  addItem: (board: string, body: CreateItem) => call('POST', `/boards/${board}/items`, body),
  updateItem: (board: string, id: string, body: UpdateItem) => call('PATCH', `/boards/${board}/items/${id}`, body),
  trash: (board: string) => call<Item[]>('GET', `/boards/${board}/trash`),
  purge: (board: string, body: PurgeItems) => call('POST', `/boards/${board}/trash/purge`, body),
  setValue: (board: string, item: string, column: string, value: unknown) => call('PUT', `/boards/${board}/items/${item}/values/${column}`, { value }),
  // Only the installed apps have these two. The snapshot stays text, so it compares and travels unchanged.
  snapshot: async () => (await request('GET', '/sync')).text(),
  merge: async (snapshot: string) => (await (await request('POST', '/sync', snapshot)).json()) as { changed: boolean },
}
