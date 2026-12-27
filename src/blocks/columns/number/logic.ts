import { z } from 'zod'
import type { ColumnLogic } from '../contract'

const settings = z.object({ prefix: z.string().max(10).default(''), suffix: z.string().max(10).default('') })
export type NumberSettings = z.infer<typeof settings>

export const number: ColumnLogic<number, NumberSettings> = {
  id: 'number',
  name: 'Number',
  hint: 'Quantity, price, minutes',
  settings,
  defaultSettings: { prefix: '', suffix: '' },
  value: () => z.number(),
  compare: (a, b) => a - b,
  toText: (v, s) => `${s.prefix}${v}${s.suffix && ` ${s.suffix}`}`,
  sample: (_, n) => (n + 1) * 3,
  fromText: (t) => {
    const n = t.trim() === '' ? NaN : Number(t.trim())
    return Number.isFinite(n) ? n : null
  },
}
