import { z } from 'zod'
import { TAG_COLORS, type ColumnLogic } from '../contract'

const option = z.object({
  id: z.string().min(1).max(64),
  name: z.string().trim().min(1).max(60),
  color: z.int().min(0).max(TAG_COLORS - 1),
  /** The type this one goes into. */
  inside: z.string().max(64).optional(),
})
export type LevelType = z.infer<typeof option>

export interface LevelSettings {
  options: LevelType[]
  /** Status moves down to everything inside, and up when everything inside agrees. */
  follow?: boolean
}

export interface LevelValue {
  type: string
  /** The id of the item this one is inside. Counts only when it fits: see family.ts. */
  parent?: string
}

/** False when going up from a type comes back to one already passed. */
export function ends(options: LevelType[], from: LevelType): boolean {
  const seen = new Set<string>()
  for (let at: LevelType | undefined = from; at; at = options.find((o) => o.id === at!.inside)) {
    if (seen.has(at.id)) return false
    seen.add(at.id)
  }
  return true
}

const settings = z
  .object({ options: z.array(option).max(100), follow: z.boolean().optional() })
  .refine((s) => s.options.every((o) => !o.inside || s.options.some((x) => x.id === o.inside)), '"inside" must be the id of another type in the list')
  .refine((s) => s.options.every((o) => ends(s.options, o)), 'Types cannot be inside each other in a circle')

const find = (s: LevelSettings, id: string) => s.options.find((o) => o.id === id)
const place = (s: LevelSettings, id: string) => s.options.findIndex((o) => o.id === id)

/** What kind of thing an item is, and which item it is inside: a lesson in a course in a path. */
export const level: ColumnLogic<LevelValue, LevelSettings> = {
  id: 'level',
  name: 'Type',
  hint: 'What it is, and what it is inside',
  settings,
  defaultSettings: { options: [] },
  value: (s) => z.object({ type: z.string().refine((v) => Boolean(find(s, v)), 'This type is not in the list'), parent: z.string().max(64).optional() }),
  compare: (a, b, s) => place(s, a.type) - place(s, b.type),
  toText: (v, s) => find(s, v.type)?.name ?? '',
  sample: (s, n) => (s.options.length ? { type: s.options[n % s.options.length]!.id } : null),
  fromText: (t, s) => {
    const found = s.options.find((o) => o.name.toLowerCase() === t.trim().toLowerCase())
    return found ? { type: found.id } : null
  },
}
