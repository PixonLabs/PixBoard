import { converts } from '../columns/registry'
import { useRates } from '../columns/ui-registry'
import { PROGRESS_FILL } from '../../web/ui/squares'
import { TAG_FILL } from '../../web/ui/tag-colors'
import type { PartProps } from './contract'
import { figures, lanes, shown, type Lane } from './data'
import { Missing } from './missing'

// Written out, so the build finds every class.
const TAG_STROKE = [
  'stroke-tag-0',
  'stroke-tag-1',
  'stroke-tag-2',
  'stroke-tag-3',
  'stroke-tag-4',
  'stroke-tag-5',
  'stroke-tag-6',
  'stroke-tag-7',
  'stroke-tag-8',
  'stroke-tag-9',
  'stroke-tag-10',
  'stroke-tag-11',
  'stroke-tag-12',
  'stroke-tag-13',
  'stroke-tag-14',
  'stroke-tag-15',
]
const PROGRESS_STROKE = { todo: 'stroke-todo', doing: 'stroke-doing', stuck: 'stroke-stuck', done: 'stroke-done' }
const fill = (c: Lane['color']) => (typeof c === 'number' ? TAG_FILL[c] : PROGRESS_FILL[c])
const stroke = (c: Lane['color']) => (typeof c === 'number' ? TAG_STROKE[c] : PROGRESS_STROKE[c])

/** Bars, a line or a ring over the lanes of one column. Each currency gets its own chart. */
export function Chart({ spec, data, items }: PartProps<'chart'>) {
  const by = data.columns.find((c) => c.id === spec.groupBy)
  const column = data.columns.find((c) => c.id === spec.column)
  useRates(column !== undefined && converts(column))
  if (!by || (spec.column && !column)) return <Missing />
  const times = data.columns.find((c) => c.id === spec.times)
  const groups = lanes(by, items, { all: data.items, only: spec.only }).map((lane) => ({ lane, found: figures(lane.items, spec.measure, column, times) }))
  const currencies = [...new Set(groups.flatMap((g) => g.found.map(([c]) => c)))]
  if (!items.length || !currencies.length) return <p className="glass p-4 text-soft">Nothing to show yet.</p>
  return (
    <>
      {currencies.map((currency) => {
        const rows = groups.map(({ lane, found }) => ({ lane, n: found.find(([c]) => c === currency)?.[1] ?? 0 }))
        const top = Math.max(...rows.map((r) => r.n), 0) || 1
        const total = rows.reduce((sum, r) => sum + Math.max(0, r.n), 0) || 1
        let turned = 0
        return (
          <figure key={currency} aria-label={`Chart by ${by.name}`} className="glass m-0 flex min-w-0 flex-1 flex-col gap-3 p-4">
            {spec.kind === 'ring' && (
              <svg viewBox="0 0 42 42" aria-hidden className="size-40 -rotate-90 self-center">
                {rows.map(({ lane, n }) => {
                  const share = (Math.max(0, n) / total) * 100
                  turned += share
                  return <circle key={lane.id} cx="21" cy="21" r="15.915" fill="none" strokeWidth="7" className={stroke(lane.color)} strokeDasharray={`${share} ${100 - share}`} strokeDashoffset={share - turned} />
                })}
              </svg>
            )}
            {spec.kind === 'line' && (
              <svg viewBox="-3 -3 106 46" aria-hidden className="h-32 w-full">
                <polyline fill="none" className="stroke-mark" strokeWidth="1.5" points={rows.map((r, i) => `${(i * 100) / Math.max(1, rows.length - 1)},${40 - (Math.max(0, r.n) / top) * 40}`).join(' ')} />
                {rows.map((r, i) => (
                  <circle key={r.lane.id} cx={(i * 100) / Math.max(1, rows.length - 1)} cy={40 - (Math.max(0, r.n) / top) * 40} r="2" className="fill-mark" />
                ))}
              </svg>
            )}
            <ul className="flex flex-col gap-2">
              {rows.map(({ lane, n }) => (
                <li key={lane.id} className="flex flex-col gap-1">
                  <span className="flex items-center gap-2">
                    <span aria-hidden className={`size-3 flex-none rounded-sm ${fill(lane.color)}`} />
                    <span dir="auto" className="min-w-0 flex-1 truncate">
                      {lane.name}
                    </span>
                    <span className="font-semibold">{shown(column, currency, n)}</span>
                  </span>
                  {spec.kind === 'bar' && <span aria-hidden className={`h-3 rounded-full ${fill(lane.color)}`} style={{ width: `${(Math.max(0, n) / top) * 100}%` }} />}
                </li>
              ))}
            </ul>
          </figure>
        )
      })}
    </>
  )
}
