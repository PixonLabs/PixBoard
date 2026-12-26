import { useState } from 'react'
import { Panel } from '../../web/ui/overlays'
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

/** Chooses which lanes and card fields one lane part shows. */
export function ShowHide({ spec, data, part, groupBy, hidden, setHidden }: PartProps<'show-hide'>) {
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
        </Panel>
      )}
    </>
  )
}
