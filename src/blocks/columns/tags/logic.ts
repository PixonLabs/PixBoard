import { z } from 'zod'
import { optionList, type ColumnLogic, type OptionList } from '../contract'

const find = (s: OptionList, id: string) => s.options.find((o) => o.id === id)

/** Several choices on one item. */
export const tags: ColumnLogic<string[], OptionList> = {
  id: 'tags',
  name: 'Tags',
  hint: 'Several labels',
  settings: optionList,
  defaultSettings: { options: [] },
  value: (s) => z.array(z.string().refine((v) => Boolean(find(s, v)), 'This option is not in the list')).max(20),
  compare: (a, b, s) => tags.toText(a, s).localeCompare(tags.toText(b, s)),
  toText: (v, s) => v.map((id) => find(s, id)?.name).filter(Boolean).join(', '),
  sample: (s, n) => (s.options.length ? [s.options[n % s.options.length]!.id] : null),
  fromText: (t, s) => {
    const names = t.split(',').map((n) => n.trim().toLowerCase())
    const found = names.map((n) => s.options.find((o) => o.name.toLowerCase() === n)?.id)
    return found.every(Boolean) ? (found as string[]) : null
  },
}
