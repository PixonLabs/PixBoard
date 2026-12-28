import { useState } from 'react'
import { TAG_FILL } from '../../web/ui/tag-colors'
import { Panel } from '../../web/ui/overlays'
import type { Column } from '../../shared/types'
import type { MoneySettings } from '../columns/registry'
import { CurrencyChoices } from '../columns/ui-registry'
import type { PartProps } from './contract'
import { lanes } from './data'

const button = 'glass flex h-12 flex-none items-center !rounded-full px-4 font-semibold'
const row = 'flex min-h-11 items-center gap-3'
const toggle = (list: string[], id: string) => (list.includes(id) ? list.filter((x) => x !== id) : [...list, id])

/** A button, a sheet of choices, and a chip for each choice that is on. */
export function Filters({ spec, data, filters, setFilters }: PartProps<'filters'>) {
  const [open, setOpen] = useState(false)
  // The lanes of every item, so a choice never leaves the sheet while it is on.
  const columns = spec.columns.flatMap((id) => data.columns.find((c) => c.id === id) ?? []).map((column) => ({ column, choices: lanes(column, data.items) }))
  const flip = (columnId: string, id: string) => setFilters({ ...filters, [columnId]: toggle(filters[columnId] ?? [], id) })
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-2">
      <button type="button" aria-haspopup="dialog" onClick={() => setOpen(true)} className={button}>
        {/* One column: the button says which, so the person finds it. */}
        {columns.length === 1 ? columns[0]!.column.name : 'Filters'}
      </button>
      {columns.flatMap(({ column, choices }) =>
        choices
          .filter((l) => filters[column.id]?.includes(l.id))
          .map((l) => (
            <button key={`${column.id}/${l.id}`} type="button" aria-label={`Remove filter ${l.name}`} onClick={() => flip(column.id, l.id)} className="h-11 rounded-full bg-ink px-3.5 text-card">
              {l.name} ×
            </button>
          )),
      )}
      {open && (
        <Panel label="Filters" onClose={() => setOpen(false)} head={<h2 className="text-xl font-semibold">Filters</h2>}>
          {columns.map(({ column, choices }) => (
            <fieldset key={column.id}>
              <legend className="font-semibold">{column.name}</legend>
              {choices.map((l) => (
                <label key={l.id} className={row}>
                  <input type="checkbox" checked={filters[column.id]?.includes(l.id) ?? false} onChange={() => flip(column.id, l.id)} className="size-5 accent-mark" />
                  <span dir="auto">{l.name}</span>
                </label>
              ))}
            </fieldset>
          ))}
          <button type="button" onClick={() => setFilters({})} className="h-11 flex-none self-start px-2 font-semibold underline">
            Clear all
          </button>
        </Panel>
      )}
    </div>
  )
}

type Option = { id: string; name: string; color: number }
const COLORS = ['Lavender', 'Blue', 'Peach', 'Green', 'Pink', 'Red', 'Yellow', 'Teal', 'Lime', 'Grey', 'Purple', 'Brown', 'Indigo', 'Gold', 'Rose', 'Aqua']

/** Each option of a column, and the colors it can have. */
function Colors({ column, onChange }: { column: Column; onChange(settings: unknown): void }) {
  const [picking, setPicking] = useState('')
  const settings = column.settings as { options?: Option[] }
  const options = settings.options ?? []
  const paint = (id: string, color: number) => {
    onChange({ ...settings, options: options.map((o) => (o.id === id ? { ...o, color } : o)) })
    setPicking('')
  }
  return (
    <fieldset>
      <legend className="pb-2 font-semibold">{column.name} colors</legend>
      <div className="flex flex-wrap gap-2">
        {options.map((o) => (
          <button key={o.id} type="button" dir="auto" aria-label={`Color of ${o.name}`} aria-expanded={picking === o.id} onClick={() => setPicking(picking === o.id ? '' : o.id)} className={`h-11 rounded-full px-4 font-medium ${TAG_FILL[o.color]}`}>
            {o.name}
          </button>
        ))}
      </div>
      {options.some((o) => o.id === picking) && (
        <div role="group" aria-label="Colors" className="grid grid-cols-4 sm:grid-cols-8 justify-items-center gap-2 pt-3">
          {COLORS.map((name, color) => (
            <button key={name} type="button" aria-label={name} aria-pressed={options.some((o) => o.id === picking && o.color === color)} onClick={() => paint(picking, color)} className={`size-11 rounded-full border border-line aria-pressed:shadow-[0_0_0_2px_var(--card),0_0_0_4px_var(--ink)] ${TAG_FILL[color]}`} />
          ))}
        </div>
      )}
    </fieldset>
  )
}

interface Extras {
  /** A money column whose currency and rates are chosen here. */
  money?: Column
  /** Columns whose option colors are chosen here. */
  colored?: Column[]
}

/** Chooses which lanes and card fields one lane part shows. */
export function ShowHide({ spec, data, actions, part, groupBy, hidden, setHidden, money, colored }: PartProps<'show-hide'> & Extras) {
  const [open, setOpen] = useState(false)
  const target = part(spec.for)
  if (target?.type !== 'cards' && target?.type !== 'list') return null
  const by = data.columns.find((c) => c.id === (groupBy[target.id] ?? target.groupBy))
  const off = hidden[target.id] ?? []
  const choice = (key: string, name: string) => (
    <label key={key} className={row}>
      <input type="checkbox" checked={!off.includes(key)} onChange={() => setHidden(target.id, toggle(off, key))} className="size-5 accent-mark" />
      <span dir="auto">{name}</span>
    </label>
  )
  return (
    <>
      <button type="button" aria-haspopup="dialog" onClick={() => setOpen(true)} className={button}>
        Show and hide
      </button>
      {open && (
        <Panel label="Show and hide" onClose={() => setOpen(false)} head={<h2 className="text-xl font-semibold">Show and hide</h2>}>
          {by && (
            <fieldset>
              <legend className="font-semibold">Lanes</legend>
              {lanes(by, data.items, { only: target.only }).map((l) => choice(`lane:${l.id}`, l.name))}
            </fieldset>
          )}
          {!!target.fields?.length && (
            <fieldset>
              <legend className="font-semibold">On each card</legend>
              {target.fields.map((id) => choice(`field:${id}`, data.columns.find((c) => c.id === id)?.name ?? ''))}
            </fieldset>
          )}
          {money && (
            <fieldset className="flex flex-col gap-3">
              <legend className="pb-2 font-semibold">Currency</legend>
              <CurrencyChoices
                settings={money.settings as MoneySettings}
                used={[...new Set(data.items.flatMap((i) => (i.values[money.id] as { currency?: string } | undefined)?.currency ?? []))]}
                onChange={(next) => actions.setSettings(money.id, next)}
              />
            </fieldset>
          )}
          {colored?.map((column) => <Colors key={column.id} column={column} onChange={(next) => actions.setSettings(column.id, next)} />)}
        </Panel>
      )}
    </>
  )
}
