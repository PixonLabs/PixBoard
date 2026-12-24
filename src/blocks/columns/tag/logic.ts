import { z } from 'zod'
import type { ColumnLogic } from '../contract'

const settings = z.object({
  options: z.array(z.object({ id: z.string().min(1).max(64), name: z.string().trim().min(1).max(60), color: z.int().min(0).max(4) })).max(100),
})
export type TagSettings = z.infer<typeof settings>
export const TAG_COLORS = 5

const find = (s: TagSettings, id: string) => s.options.find((o) => o.id === id)
const place = (s: TagSettings, id: string) => s.options.findIndex((o) => o.id === id)

/** One choice from a list. The cell stores the option's id, so renaming an option updates every item. */
export const tag: ColumnLogic<string, TagSettings> = {
  id: 'tag',
  name: 'Tag',
  hint: 'Subject, store, type',
  settings,
  defaultSettings: { options: [] },
  value: (s) => z.string().refine((v) => Boolean(find(s, v)), 'This option is not in the list'),
  compare: (a, b, s) => place(s, a) - place(s, b),
  toText: (v, s) => find(s, v)?.name ?? '',
  fromText: (t, s) => s.options.find((o) => o.name.toLowerCase() === t.trim().toLowerCase())?.id ?? null,
}
