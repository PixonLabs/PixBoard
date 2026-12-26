import { itemProgress, progressColumn } from '../../columns/registry'
import { Badges } from '../../columns/ui-registry'
import { AddLine } from '../../../web/ui/fields'
import { GroupHead, groupMenu } from '../../../web/ui/group-head'
import { Plus } from '../../../web/ui/icons'
import { itemMenu, useMenu } from '../../../web/ui/menu'
import { SquareButton } from '../../../web/ui/squares'
import type { View, ViewProps } from '../contract'

function Checklist({ data, items, searching, actions, onOpen }: ViewProps) {
  const canTap = Boolean(progressColumn(data.columns))
  const menu = useMenu()
  const inGroup = (group: (typeof data.groups)[number]) => menu(() => groupMenu(group, !data.items.some((i) => i.groupId === group.id), data.groups.length === 1, actions))
  return (
    <div className="max-w-[980px] gap-x-10 md:columns-[340px] md:[column-count:2]">
      {data.groups.map((group) => {
        const rows = items.filter((i) => i.groupId === group.id)
        if (searching && !rows.length) return null
        const states = rows.map((i) => itemProgress(data.columns, i))
        return (
          <section key={group.id} aria-label={group.name} onContextMenu={inGroup(group)} className="glass mb-4 break-inside-avoid px-4 pt-3 pb-3">
            <GroupHead group={group} states={states} canRemove={!searching && !rows.length && data.groups.length > 1} actions={actions} />
            <ul>
              {rows.map((item, n) => (
                <li key={item.id} onContextMenu={menu(() => itemMenu(item, actions, onOpen))} className="-ms-1.5 flex min-h-13 items-center gap-1.5 border-b border-line max-md:min-h-15">
                  <SquareButton size={30} state={states[n]!} name={item.name} onTap={canTap ? () => actions.tapSquare(item) : undefined} />
                  <button
                    type="button"
                    onClick={() => onOpen(item.id)}
                    className="flex min-h-11 min-w-0 flex-1 flex-col justify-center gap-1 py-2 md:flex-row md:items-center md:justify-between md:gap-3"
                  >
                    <span dir="auto" className={`min-w-0 text-[17px] max-md:self-start wrap-anywhere max-md:font-medium ${states[n] === 'done' ? 'text-soft line-through' : ''}`}>
                      {item.name}
                    </span>
                    <span className="flex max-w-full flex-wrap items-center gap-2 md:max-w-1/2 md:flex-row-reverse">
                      <Badges item={item} columns={data.columns} data={data} />
                    </span>
                  </button>
                </li>
              ))}
            </ul>
            <div className="flex items-center max-md:hidden">
              <span className="grid w-11 place-items-center text-soft">
                <Plus />
              </span>
              <AddLine label={`Add an item to ${group.name}`} placeholder="Add an item" className="h-12 text-[17px]" onAdd={(name) => actions.addItem(group.id, name)} />
            </div>
          </section>
        )
      })}
    </div>
  )
}

export const checklist: View = { id: 'checklist', name: 'Checklist', phoneName: 'List', Component: Checklist }
