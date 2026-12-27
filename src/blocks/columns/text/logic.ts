import { z } from 'zod'
import type { ColumnLogic } from '../contract'

export const text: ColumnLogic<string, object> = {
  id: 'text',
  name: 'Text',
  hint: 'Anything else',
  settings: z.object({}),
  defaultSettings: {},
  value: () => z.string().min(1).max(1000),
  compare: (a, b) => a.localeCompare(b),
  toText: (v) => v,
  sample: (_, n) => `Text ${n + 1}`,
  fromText: (t) => t.trim() || null,
}
