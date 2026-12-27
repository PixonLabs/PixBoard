import { z } from 'zod'
import { optionList, type ColumnLogic, type OptionList } from '../contract'

export type TagSettings = OptionList

const find = (s: TagSettings, id: string) => s.options.find((o) => o.id === id)
const place = (s: TagSettings, id: string) => s.options.findIndex((o) => o.id === id)

/** One choice from a list. The cell stores the option's id, so renaming an option updates every item. */
export const tag: ColumnLogic<string, TagSettings> = {
  id: 'tag',
  name: 'Tag',
  hint: 'Subject, store, stage',
  settings: optionList,
  defaultSettings: { options: [] },
  value: (s) => z.string().refine((v) => Boolean(find(s, v)), 'This option is not in the list'),
  compare: (a, b, s) => place(s, a) - place(s, b),
  toText: (v, s) => find(s, v)?.name ?? '',
  sample: (s, n) => s.options[n % s.options.length]?.id ?? null,
  fromText: (t, s) => s.options.find((o) => o.name.toLowerCase() === t.trim().toLowerCase())?.id ?? null,
  // Stages: ticking goes to the first done option, unticking to the first option.
  progress: {
    rank: 0,
    applies: (s) => s.options.some((o) => o.progress),
    of: (v, s) => (v && find(s, v)?.progress) || 'todo',
    next: (v, s) => ((v && find(s, v)?.progress === 'done' ? s.options[0] : s.options.find((o) => o.progress === 'done'))?.id ?? v),
  },
}
