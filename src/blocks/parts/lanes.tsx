import { converts } from '../columns/registry'
import { useRates } from '../columns/ui-registry'
import type { Column, Item } from '../../shared/types'
import { AddLine } from '../../web/ui/fields'
import { itemMenu, useMenu } from '../../web/ui/menu'
import { PROGRESS_FILL, SquareButton } from '../../web/ui/squares'
import { TAG_FILL } from '../../web/ui/tag-colors'
import { itemProgress, progressColumn } from '../columns/registry'
import { Badges } from '../columns/ui-registry'
import type { PartProps, Screen } from './contract'
import { useLaneDrag } from './drag'
import { lanes, measure, moved, starting, type Lane } from './data'
import { Inside } from './inside'
import { Missing } from './missing'

const fill = (color: Lane['color']) => (typeof color === 'number' ? TAG_FILL[color] : PROGRESS_FILL[color])

/** One item: its square, its name, the chosen fields, and with `nested` what is inside it. */
export function Card({ item, fields, data, actions, onOpen, drag, nested }: Screen & { item: Item; fields: Column[]; drag?: boolean; nested?: boolean }) {
  const menu = useMenu()
  return (
    <div onContextMenu={menu(() => itemMenu(item, actions, onOpen))} data-item={drag ? item.id : undefined} className={`glass flex flex-col !rounded-2xl p-2 ${drag ? 'cursor-grab select-none [-webkit-touch-callout:none] [&_input]:select-text' : ''}`}>
      <div className="flex items-start gap-1">
        {progressColumn(data.columns) && <SquareButton state={itemProgress(data.columns, item)} name={item.name} onTap={() => actions.tapSquare(item)} />}
        <button type="button" onClick={() => onOpen(item.id)} className="flex min-w-0 flex-1 flex-col gap-2 py-2.5 pe-1">
          <span dir="auto" className={`max-w-full font-medium wrap-anywhere ${itemProgress(data.columns, item) === 'done' ? 'text-soft line-through' : ''}`}>
            {item.name}
          </span>
          <span className="flex max-w-full flex-wrap items-center gap-2 empty:hidden">
            <Badges item={item} columns={fields} data={data} />
            {item.id.startsWith('sample-') && <span className="text-sm text-soft">Sample</span>}
          </span>
        </button>
      </div>
      {nested && <Inside item={item} data={data} actions={actions} onOpen={onOpen} />}
    </div>
  )
}

/** Dropping a card in a lane gives it what the lane stands for. */
function useDrop(screen: Screen, by: Column | undefined) {
  return useLaneDrag<HTMLDivElement>((itemId, laneId) => {
    if (!by) return
    if (by.type === 'level') {
      const value = moved(by, screen.data.items, itemId, laneId)
      if (value) screen.actions.setValue(itemId, by.id, value)
      return
    }
    const found = lanes(by, screen.data.items)
    const to = found.find((l) => l.id === laneId)
    const from = found.find((l) => l.items.some((i) => i.id === itemId))
    if (to && to.set !== undefined && to.id !== from?.id) screen.actions.setValue(itemId, by.id, to.set)
  })
}

const over = 'data-over:outline-2 data-over:outline-offset-4 data-over:outline-soft data-over:outline-dashed'

/** A new line at the bottom of a lane lands in that lane. */
function add(screen: Screen, spec: { only?: string; children?: boolean }, column: Column | undefined, lane: Lane | undefined) {
  const group = screen.data.groups[0]
  if (!group || (lane && lane.set === undefined)) return null
  const { values, name } = starting(spec, screen.data.columns, column, lane?.set)
  return (
    <AddLine
      label={lane ? `New ${name ?? 'item'} in ${lane.name}` : `New ${name ?? 'item'}`}
      placeholder={`Add ${name ?? 'an item'}`}
      className="h-11 bg-ink/8 !rounded-full px-4"
      onAdd={(text) => screen.actions.addItem(group.id, text, values)}
    />
  )
}

const chosen = (screen: Screen, part: string, ids: string[] = []) =>
  ids.filter((id) => !screen.hidden[part]?.includes(`field:${id}`)).flatMap((id) => screen.data.columns.find((c) => c.id === id) ?? [])
/** Without the lanes that were hidden, or that a filter on the lanes' own column leaves out. */
const visible = (screen: Screen, part: string, by: Column, list: Lane[]) => {
  // A chosen parent that is gone narrows nothing.
  const picked = screen.filters[by.id]?.filter((id) => by.type !== 'level' || !id || screen.data.items.some((i) => i.id === id))
  // Parent lanes: the choice may be a grandparent, so a lane with items stays.
  return list.filter((l) => !screen.hidden[part]?.includes(`lane:${l.id}`) && (!picked?.length || picked.includes(l.id) || (by.type === 'level' && l.items.length > 0)))
}

export function Cards(screen: PartProps<'cards'>) {
  const { spec, data, items } = screen
  const by = data.columns.find((c) => c.id === (screen.groupBy[spec.id] ?? spec.groupBy))
  const box = useDrop(screen, by)
  useRates(data.columns.some(converts))
  if (!by) return <Missing />
  const fields = chosen(screen, spec.id, spec.fields)
  // A count is already the number in the lane's title.
  const total = spec.total && spec.total.measure !== 'count' ? data.columns.find((c) => c.id === spec.total!.column) : undefined
  return (
    <div ref={box} className="flex gap-3 overflow-x-auto p-1.5 pb-2">
      {visible(screen, spec.id, by, lanes(by, items, { all: data.items, only: spec.only })).map((lane) => (
        <section key={lane.id} data-lane={lane.id} aria-label={lane.name} className={`lane flex min-h-60 w-[260px] flex-none flex-col gap-2.5 md:min-w-[200px] md:flex-1 ${over}`}>
          <h2 className={`flex min-h-11 items-center justify-between gap-2 rounded-md px-3.5 font-semibold ${fill(lane.color)}`}>
            <span className="min-w-0 truncate">{lane.name}</span>
            <span className="flex-none">
              {lane.items.length}
              {total && ` · ${measure(lane.items, spec.total!.measure, total)}`}
            </span>
          </h2>
          {lane.items.map((item) => (
            <Card key={item.id} {...screen} item={item} fields={fields} drag={spec.drag} nested={spec.children} />
          ))}
          {add(screen, spec, by, lane)}
        </section>
      ))}
    </div>
  )
}

export function List(screen: PartProps<'list'>) {
  const { spec, data, items } = screen
  const groupBy = screen.groupBy[spec.id] ?? spec.groupBy
  const by = groupBy ? data.columns.find((c) => c.id === groupBy) : undefined
  const box = useDrop(screen, by)
  if (groupBy && !by) return <Missing />
  const fields = chosen(screen, spec.id, spec.fields)
  return (
    <div ref={box} className="flex flex-col gap-4">
      {(by ? visible(screen, spec.id, by, lanes(by, items, { all: data.items, only: spec.only })) : [undefined]).map((lane) => (
        <section key={lane?.id ?? 'all'} data-lane={lane?.id} aria-label={lane?.name ?? 'Items'} className={`flex flex-col gap-2 rounded-md ${over}`}>
          {lane && <h2 className={`w-fit rounded-md px-3 py-1.5 font-semibold ${fill(lane.color)}`}>{lane.name}</h2>}
          {(lane?.items ?? items).map((item) => (
            <Card key={item.id} {...screen} item={item} fields={fields} drag={spec.drag} nested={spec.children} />
          ))}
          {add(screen, spec, by, lane)}
        </section>
      ))}
    </div>
  )
}
