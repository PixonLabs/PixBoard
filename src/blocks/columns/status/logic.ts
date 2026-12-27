import { z } from 'zod'
import type { Progress } from '../../../shared/types'
import type { ColumnLogic } from '../contract'

export const STATUSES: { id: Progress; name: string }[] = [
  { id: 'todo', name: 'To do' },
  { id: 'doing', name: 'Working' },
  { id: 'stuck', name: 'Stuck' },
  { id: 'done', name: 'Done' },
]
const order = (v: Progress) => STATUSES.findIndex((s) => s.id === v)
const nextOnTap: Record<Progress, Progress> = { todo: 'doing', doing: 'done', stuck: 'doing', done: 'todo' }

export const status: ColumnLogic<Progress, object> = {
  id: 'status',
  name: 'Status',
  hint: 'Where it stands',
  settings: z.object({}),
  defaultSettings: {},
  value: () => z.enum(['todo', 'doing', 'stuck', 'done']),
  compare: (a, b) => order(a) - order(b),
  toText: (v) => STATUSES[order(v)]!.name,
  sample: (_, n) => STATUSES[n % STATUSES.length]!.id,
  fromText: (t) => STATUSES.find((s) => s.name.toLowerCase() === t.trim().toLowerCase())?.id ?? null,
  progress: { rank: 2, of: (v) => v ?? 'todo', next: (v) => nextOnTap[v ?? 'todo'] },
}
