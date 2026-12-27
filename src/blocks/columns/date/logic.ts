import { z } from 'zod'
import type { ColumnLogic } from '../contract'

const day = z.iso.date()
const format = new Intl.DateTimeFormat('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' })

/** A calendar day, stored as YYYY-MM-DD so it never shifts between time zones. */
export const date: ColumnLogic<string, object> = {
  id: 'date',
  name: 'Date',
  hint: 'A day',
  settings: z.object({}),
  defaultSettings: {},
  value: () => day,
  compare: (a, b) => (a < b ? -1 : a > b ? 1 : 0),
  toText: (v) => format.format(new Date(`${v}T00:00:00Z`)).replace(',', ''),
  sample: (_, n) => new Date(Date.now() + (n - 1) * 86_400_000).toISOString().slice(0, 10),
  fromText: (t) => day.safeParse(t.trim()).data ?? null,
}
