import { useState } from 'react'
import { itemMenu, useMenu } from '../../web/ui/menu'
import { Panel } from '../../web/ui/overlays'
import { TrashPanel } from './trash'
import { Squares, progressText } from '../../web/ui/squares'
import { AddLine } from '../../web/ui/fields'
import { Plus, Search as Glass } from '../../web/ui/icons'
import { family } from '../columns/family'
import { itemProgress } from '../columns/registry'
import { converts } from '../columns/registry'
import { Cell, useRates } from '../columns/ui-registry'
import type { PartProps, Screen } from './contract'
import { measure } from './data'
import { Missing } from './missing'

export function Table({ spec, data, items, actions, onOpen }: Pick<PartProps<'table'>, 'spec' | 'data' | 'items' | 'actions' | 'onOpen'>) {
  const menu = useMenu()
  const columns = spec.columns.flatMap((id) => data.columns.find((c) => c.id === id) ?? [])
  return (
    <div className="glass overflow-x-auto p-3">
      <table className="w-full border-collapse text-start">
        <thead>
          <tr className="text-sm text-soft">
            <th className="px-3 py-2 text-start font-medium">Item</th>
            {columns.map((c) => (
              <th key={c.id} dir="auto" className="px-3 py-2 text-start font-medium">
                {c.name}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {items.map((item) => (
            <tr key={item.id} onContextMenu={menu(() => itemMenu(item, actions, onOpen))} className="border-t border-line">
              <th className="p-0 text-start font-medium">
                <button type="button" dir="auto" onClick={() => onOpen(item.id)} className="min-h-11 w-full min-w-32 px-3">
                  {item.name}
                </button>
              </th>
              {columns.map((c) => (
                <td key={c.id}>
                  <Cell item={item} column={c} data={data} actions={actions} />
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

export function BigNumber({ spec, data, items }: PartProps<'number'>) {
  const column = data.columns.find((c) => c.id === spec.column)
  useRates(column !== undefined && converts(column))
  if (spec.column && !column) return <Missing />
  const times = data.columns.find((c) => c.id === spec.times)
  return (
    <div className="glass flex min-w-0 flex-1 flex-col gap-1 p-4">
      <span className="text-soft">{spec.label}</span>
      <span className="text-[28px] font-bold wrap-anywhere">{measure(items, spec.measure, column, times)}</span>
    </div>
  )
}

export function Progress({ data, items }: PartProps<'progress'>) {
  const states = items.map((i) => itemProgress(data.columns, i))
  return (
    <div className="flex flex-wrap items-center gap-3">
      <Squares states={states} size={24} max={60} />
      <span className="text-soft">{progressText(states)}</span>
    </div>
  )
}

export const Text = ({ spec }: PartProps<'text'>) =>
  spec.style === 'note' ? (
    <p dir="auto" className="text-soft">
      {spec.text}
    </p>
  ) : (
    <h2 dir="auto" className="text-[22px] font-bold">
      {spec.text}
    </h2>
  )

export function Add({ spec, data, actions }: PartProps<'add'>) {
  const group = data.groups[0]
  if (!group) return null
  return (
    <div className="glass flex min-w-0 flex-1 p-2">
      <AddLine label={spec.label ?? 'New item'} placeholder={spec.label ?? 'New item'} className="h-11 !rounded-full bg-ink/8 px-4" onAdd={(name) => actions.addItem(group.id, name, spec.values ?? {})} />
    </div>
  )
}

export const Search = ({ query, setQuery }: PartProps<'search'>) => (
  <label className="glass flex h-12 min-w-40 flex-1 items-center gap-2 px-4 text-soft">
    <Glass />
    <input type="search" dir="auto" aria-label="Search" placeholder="Search" value={query} onChange={(e) => setQuery(e.target.value)} className="h-9 min-w-0 flex-1 rounded bg-transparent text-ink" />
  </label>
)

export function Switcher({ spec, data, groupBy, setGroupBy, part }: PartProps<'switcher'>) {
  const target = part(spec.for)
  const now = groupBy[spec.for] ?? (target?.type === 'cards' || target?.type === 'list' ? target.groupBy : undefined)
  return (
    <div role="group" aria-label="Group by" className="glass flex flex-none items-center gap-1 overflow-x-auto p-1">
      {spec.choices.map((id) => {
        const column = data.columns.find((c) => c.id === id)
        return (
          column && (
            <button key={id} type="button" aria-pressed={id === now} onClick={() => setGroupBy(spec.for, id)} className="h-10 flex-none rounded-full px-3.5 font-medium aria-pressed:bg-ink aria-pressed:text-card">
              {column.name}
            </button>
          )
        )
      })}
    </div>
  )
}

export function Button({ spec, data, actions, onOpen, onScreen }: PartProps<'button'>) {
  const [open, setOpen] = useState(false)
  const { action } = spec
  const press = () => {
    if (action.do === 'screen') return onScreen(action.screen)
    if (action.do !== 'add') return setOpen(true)
    const group = data.groups[0]
    if (group) onOpen(actions.addItem(group.id, 'New item', action.values ?? {}))
  }
  // Every item of the board in that state, whatever the screen is narrowed to.
  const doomed = () => {
    if (action.do !== 'trashAll') return []
    const column = data.columns.find((c) => c.id === action.column)
    const found = column ? data.items.filter((i) => (i.values[column.id] ?? (column.type === 'status' ? 'todo' : column.type === 'checkbox' ? false : null)) === action.value) : []
    // What is inside goes too.
    return [...new Set(found.flatMap((i) => [i, ...(family(data.columns, data.items)?.inside(i) ?? [])]))]
  }
  const n = open ? doomed().length : 0
  return (
    <>
      <button type="button" onClick={press} className="flex h-12 flex-none items-center gap-2 self-start rounded-full bg-accent px-5 font-semibold text-on-accent">
        {action.do === 'add' && <Plus />}
        {spec.label}
      </button>
      {open && action.do === 'trash' && <TrashPanel actions={actions} onClose={() => setOpen(false)} />}
      {open && action.do === 'trashAll' && (
        <Panel label={spec.label} onClose={() => setOpen(false)} head={<h2 className="text-xl font-semibold">{spec.label}</h2>}>
          <p>{n ? `Move ${n} ${n === 1 ? 'item' : 'items'} to the trash?` : 'There is nothing to move.'}</p>
          {n > 0 && (
            <button
              type="button"
              className="h-12 flex-none rounded-full bg-accent text-center font-semibold text-on-accent"
              onClick={() => {
                actions.removeItems(doomed())
                setOpen(false)
              }}
            >
              Move to the trash
            </button>
          )}
        </Panel>
      )}
    </>
  )
}

export type { Screen }
