import { z } from 'zod'
import type { ColumnLogic } from '../contract'

export const checkbox: ColumnLogic<boolean, object> = {
  id: 'checkbox',
  name: 'Checkbox',
  hint: 'Done or not',
  settings: z.object({}),
  defaultSettings: {},
  value: () => z.boolean(),
  compare: (a, b) => Number(a) - Number(b),
  toText: (v) => (v ? 'Yes' : 'No'),
  sample: (_, n) => n % 2 === 0,
  fromText: (t) => (/^(yes|true|x|1)$/i.test(t.trim()) ? true : /^(no|false|0)$/i.test(t.trim()) ? false : null),
  progress: { rank: 1, of: (v) => (v ? 'done' : 'todo'), next: (v) => !v },
}
