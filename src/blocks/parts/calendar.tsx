import { useState } from 'react'
import { AddLine } from '../../web/ui/fields'
import { PROGRESS_FILL } from '../../web/ui/squares'
import { TAG_FILL } from '../../web/ui/tag-colors'
import type { PartProps } from './contract'
import { day, lanes, starting } from './data'
import { Card } from './lanes'
import { Missing } from './missing'

const round = 'grid size-11 place-items-center rounded-full text-xl'

/** A month with a dot for each item, and the chosen day's items under it. */
export function Calendar(screen: PartProps<'calendar'>) {
  const { spec, data, items, actions } = screen
  const today = day(new Date())
  const [picked, setPicked] = useState(today)
  const [month, setMonth] = useState(() => new Date(new Date().getFullYear(), new Date().getMonth(), 1))
  const date = data.columns.find((c) => c.id === spec.date)
  if (!date) return <Missing />
  const colorBy = data.columns.find((c) => c.id === spec.colorBy)
  const colored = colorBy ? lanes(colorBy, items) : []
  const dot = (id: string) => {
    const color = colored.find((l) => l.items.some((i) => i.id === id))?.color
    // The to-do gray can't be seen on the chosen day.
    return color === undefined || color === 'todo' ? 'bg-mark' : typeof color === 'number' ? TAG_FILL[color] : PROGRESS_FILL[color]
  }
  const on = (d: string) => items.filter((i) => i.values[date.id] === d)
  const length = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate()
  const turn = (by: number) => setMonth(new Date(month.getFullYear(), month.getMonth() + by, 1))
  const title = (d: string) => new Date(`${d}T00:00`).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })
  const group = data.groups[0]
  const added = starting(spec, data.columns)
  return (
    <div className="flex flex-col gap-3">
      <div className="glass p-2">
        <div className="flex items-center justify-between">
          <button type="button" aria-label="Previous month" className={round} onClick={() => turn(-1)}>
            ‹
          </button>
          <h2 className="font-semibold">{month.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })}</h2>
          <button type="button" aria-label="Next month" className={round} onClick={() => turn(1)}>
            ›
          </button>
        </div>
        <div className="grid grid-cols-7 text-center text-sm">
          {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => (
            <span key={d} className="py-1 text-soft">
              {d}
            </span>
          ))}
          {Array.from({ length: month.getDay() }, (_, i) => (
            <span key={`before${i}`} />
          ))}
          {Array.from({ length }, (_, i) => {
            const d = day(month, i)
            const found = on(d)
            return (
              <button
                key={d}
                type="button"
                aria-pressed={d === picked}
                aria-label={`${title(d)}, ${found.length} items`}
                onClick={() => setPicked(d)}
                className={`flex min-h-12 min-w-0 flex-col items-center justify-center gap-1 rounded-xl aria-pressed:bg-ink aria-pressed:text-card ${d === today ? 'font-bold underline' : ''}`}
              >
                {i + 1}
                <span className="flex h-1.5 gap-0.5">
                  {found.slice(0, 4).map((item) => (
                    <span key={item.id} className={`size-1.5 rounded-full ${dot(item.id)}`} />
                  ))}
                </span>
              </button>
            )
          })}
        </div>
      </div>
      <section aria-label={title(picked)} className="flex flex-col gap-2">
        <h3 className="font-semibold">{title(picked)}</h3>
        {on(picked).map((item) => (
          <Card key={item.id} {...screen} item={item} fields={[]} />
        ))}
        {group && <AddLine label={`New item on ${title(picked)}`} placeholder={`Add ${added.name ?? 'an item'}`} className="h-11 !rounded-full bg-ink/8 px-4" onAdd={(name) => actions.addItem(group.id, name, { ...added.values, [date.id]: picked })} />}
      </section>
    </div>
  )
}
