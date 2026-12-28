import { z } from 'zod'
import { sourceUrl } from './source'

// A mini app is data, never code. Unknown fields are refused, so the format can say only what is here.
// Letters of any language: models name things in the person's own.
const id = z.string().regex(/^[\p{L}\p{M}\p{N}_ -]{1,64}$/u)
const label = z.string().trim().min(1).max(80)
const columnIds = z.array(id).max(20)
const measure = z.enum(['count', 'sum', 'average', 'min', 'max'])
const values = z.record(id, z.union([z.string().max(2000), z.number(), z.boolean(), z.array(z.string().max(64)).max(20), z.strictObject({ amount: z.number(), currency: z.string().max(3) }), z.strictObject({ type: id })]))
// Just the items of one type of the `level` column.
const only = id.optional()
const part = <T extends string, S extends z.ZodRawShape>(type: T, shape: S) => z.strictObject({ id, type: z.literal(type), ...shape })

export const PART = z.discriminatedUnion('type', [
  part('cards', { groupBy: id, only, children: z.boolean().optional(), drag: z.boolean().optional(), fields: columnIds.optional(), total: z.strictObject({ measure, column: id.optional() }).optional() }),
  part('list', { groupBy: id.optional(), only, children: z.boolean().optional(), drag: z.boolean().optional(), fields: columnIds.optional() }),
  part('table', { columns: columnIds, only }),
  part('number', { label, measure, column: id.optional(), times: id.optional(), only }),
  part('progress', { only }),
  part('text', { text: z.string().max(500), style: z.enum(['heading', 'note']).optional() }),
  part('calendar', { date: id, colorBy: id.optional(), only }),
  part('chart', { kind: z.enum(['bar', 'line', 'ring']), groupBy: id, measure, column: id.optional(), times: id.optional(), only }),
  part('filters', { columns: columnIds.min(1) }),
  part('show-hide', { for: id }),
  part('add', { label: label.optional(), values: values.optional() }),
  part('search', {}),
  // A custom screen: what it should do, and the page the AI wrote for it in a second request.
  part('html', { about: z.string().trim().min(1).max(600), code: z.string().max(100_000).optional() }),
  part('switcher', { for: id, choices: columnIds.min(2) }),
  part('button', {
    label,
    action: z.discriminatedUnion('do', [
      z.strictObject({ do: z.literal('add'), values: values.optional() }),
      z.strictObject({ do: z.literal('screen'), screen: id }),
      z.strictObject({ do: z.literal('trash') }),
      z.strictObject({ do: z.literal('trashAll'), column: id, value: z.union([z.string().max(64), z.boolean()]) }),
    ]),
  }),
  part('row', { parts: z.array(id).min(1).max(6) }),
])

export const miniApp = z.strictObject({
  format: z.literal(1),
  name: label,
  screens: z.array(z.strictObject({ id, name: label, parts: z.array(id).max(20) })).min(1).max(6),
  parts: z.array(PART).max(40),
})

// The names a page's code uses for the columns. Every item has `id` and `name` already.
const key = z.string().regex(/^[a-z][A-Za-z0-9]{0,39}$/).refine((k) => k !== 'id' && k !== 'name' && !(k in Object.prototype), 'This name is taken')

const cells = z.record(z.string(), z.unknown())
/** One function of an app. Which of the optional fields a kind needs is checked on the board: see check.ts. */
export const appFunction = z.strictObject({
  name: key,
  title: label,
  about: z.string().trim().min(1).max(500),
  kind: z.enum(['value', 'total', 'action', 'rule']),
  gives: z.enum(['number', 'money', 'text', 'date', 'checkbox']).optional(),
  // Keys of columns, and for changes the words 'name', 'add', 'trash', for on the word 'add'.
  changes: z.array(z.string().max(40)).max(23).optional(),
  on: z.array(z.string().max(40)).max(21).optional(),
  examples: z.array(z.strictObject({ items: z.array(cells).min(1).max(8), was: cells.optional(), gives: z.unknown() })).max(4),
})

/** The day it is in every example, a Monday. */
export const EXAMPLE_TODAY = '2027-01-04'

/** An app made of React pages the AI wrote. Only the TSX is saved: it is compiled where it opens. */
export const reactApp = z
  .strictObject({
    // 3 has functions, which a PixBoard before them can't run.
    format: z.literal([2, 3]),
    name: label,
    keys: z.record(key, id),
    screens: z.array(z.strictObject({ id, name: label, about: z.string().trim().min(1).max(1500), only: z.string().max(64).optional(), code: z.string().max(100_000).optional() })).min(1).max(6),
    functions: z.strictObject({ code: z.string().max(30 * 1024), list: z.array(appFunction).max(20) }).optional(),
    sources: z
      .array(z.strictObject({ as: key, about: z.string().trim().min(1).max(200), url: z.string().max(500).refine((u) => sourceUrl(u) !== undefined, 'Not a web address PixBoard may read'), every: z.enum(['hour', 'day']) }))
      .max(3)
      .optional(),
  })
  .refine((a) => (a.format === 3) === Boolean(a.functions), { message: 'An app has format 3 exactly when it has functions', path: ['format'] })

/** The app with only these keys: a function can't name a column that is not there. */
export function withKeys(app: ReactApp, keys: Record<string, string>): ReactApp {
  const known = (words: string[] | undefined) => words?.filter((w) => Object.hasOwn(keys, w) || !Object.hasOwn(app.keys, w))
  const list = app.functions?.list.map((f) => ({ ...f, ...(f.changes && { changes: known(f.changes) }), ...(f.on && { on: known(f.on) }) }))
  return { ...app, keys, ...(list && { functions: { ...app.functions!, list } }) }
}

export const anyApp = z.discriminatedUnion('format', [miniApp, reactApp])

export const APP_SIZE = 32 * 1024
/** All custom screens, or pages and functions, of an app together, counted apart. */
export const CODE_SIZE = 100 * 1024

export type MiniApp = z.infer<typeof miniApp>
export type ReactApp = z.infer<typeof reactApp>
export type AppFunction = z.infer<typeof appFunction>
export type AnyApp = z.infer<typeof anyApp>
export type Part = z.infer<typeof PART>
export type PartOf<T extends Part['type']> = Extract<Part, { type: T }>
export type Measure = z.infer<typeof measure>
export interface SavedApp {
  id: string
  name: string
  definition: unknown
}
