export interface Template {
  id: string
  name: string
  hint: string
  /** What the new board is called. */
  boardName: string
  view: string
  groups: string[]
  columns: { type: string; name: string; settings?: unknown }[]
  /** A tiny picture of the board: one character per square. */
  picture: string[]
}
