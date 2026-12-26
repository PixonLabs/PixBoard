import { z } from 'zod'
import type { ColumnLogic } from '../contract'

const address = z.url({ protocol: /^https$/ }).max(2000)

export const link: ColumnLogic<string, object> = {
  id: 'link',
  name: 'Link',
  hint: 'A web page',
  settings: z.object({}),
  defaultSettings: {},
  value: () => address,
  compare: (a, b) => a.localeCompare(b),
  toText: (v) => v,
  fromText: (t) => address.safeParse(/^https?:\/\//i.test(t.trim()) ? t.trim().replace(/^http:/i, 'https:') : `https://${t.trim()}`).data ?? null,
}
