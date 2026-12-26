import { useState } from 'react'
import type { Progress } from '../../../shared/types'
import { itemProgress } from '../../columns/registry'
import { Badges } from '../../columns/ui-registry'
import { AddLine } from '../../../web/ui/fields'
import { Plus } from '../../../web/ui/icons'
import { itemMenu, useMenu } from '../../../web/ui/menu'
import { PROGRESS_FILL, PROGRESS_NAMES } from '../../../web/ui/squares'
import type { View, ViewProps } from '../contract'

const LANES: Progress[] = ['todo', 'doing', 'stuck', 'done']

function Kanban({ data, items, actions, onOpen }: ViewProps) {
  const menu = useMenu()
  const [over, setOver] = useState<Progress | null>(null)
  const status = data.columns.find((c) => c.type === 'status')!
  // Same order as the other views: by group, then by place in the group.
  const ordered = data.groups.flatMap((g) => items.filter((i) => i.groupId === g.id))
  return (
    <div className="flex items-start gap-4 max-md:w-max max-md:gap-3">
      {LANES.map((lane) => {
        const cards = ordered.filter((i) => itemProgress([status], i) === lane)
        return (
          <section
            key={lane}
            aria-label={PROGRESS_NAMES[lane]}
            onDragOver={(e) => {
              e.preventDefault()
              setOver(lane)
            }}
            onDragLeave={(e) => !e.currentTarget.contains(e.relatedTarget as Node) && setOver(null)}
            onDrop={(e) => {
              e.preventDefault()
              setOver(null)
              const id = e.dataTransfer.getData('text/plain')
              const item = data.items.find((i) => i.id === id)
              if (item && itemProgress([status], item) !== lane) actions.setValue(id, status.id, lane)
            }}
            className={`flex min-h-96 min-w-0 flex-col gap-2.5 rounded-md max-md:w-[270px] md:flex-1 ${over === lane ? 'outline-2 outline-offset-4 outline-soft outline-dashed' : ''}`}
          >
            <h2 className={`flex h-11 items-center justify-between rounded-md px-3.5 text-base font-semibold ${PROGRESS_FILL[lane]}`}>
              <span>{PROGRESS_NAMES[lane]}</span>
              <span>{cards.length}</span>
            </h2>
            {cards.map((item) => (
              <button
                key={item.id}
                type="button"
                draggable
                onDragStart={(e) => e.dataTransfer.setData('text/plain', item.id)}
                onClick={() => onOpen(item.id)}
                onContextMenu={menu(() => itemMenu(item, actions, onOpen))}
                className="glass flex flex-col gap-3 !rounded-2xl p-3.5"
              >
                <span dir="auto" className="max-w-full self-start font-medium wrap-anywhere">
                  {item.name}
                </span>
                <span className="flex max-w-full flex-wrap items-center gap-2 empty:hidden">
                  <Badges item={item} columns={data.columns} data={data} />
                </span>
              </button>
            ))}
            {/* A phone adds from the bar at the bottom. */}
            {data.groups[0] && (
              <div className="glass flex items-center !rounded-2xl pe-2 max-md:hidden">
                <span className="grid w-11 flex-none place-items-center text-soft">
                  <Plus />
                </span>
                <AddLine
                  label={`Add an item to ${PROGRESS_NAMES[lane]}`}
                  placeholder="Add an item"
                  className="h-12"
                  onAdd={(name) => actions.addItem(data.groups[0]!.id, name, { [status.id]: lane })}
                />
              </div>
            )}
          </section>
        )
      })}
    </div>
  )
}

export const kanban: View = {
  id: 'kanban',
  name: 'Kanban',
  phoneName: 'Kanban',
  needs: { type: 'status', why: 'Kanban sorts items by status, and this board has no Status column yet.' },
  Component: Kanban,
}
