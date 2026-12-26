import { itemProgress, progressColumn } from '../../columns/registry'
import { Cell } from '../../columns/ui-registry'
import { AddLine, EditableText } from '../../../web/ui/fields'
import { GroupHead, groupMenu } from '../../../web/ui/group-head'
import { Plus } from '../../../web/ui/icons'
import { itemMenu, useMenu } from '../../../web/ui/menu'
import { SquareButton } from '../../../web/ui/squares'
import type { View, ViewProps } from '../contract'

const line = 'border-b border-line'

function Table({ data, items, searching, actions, onOpen }: ViewProps) {
  const canTap = Boolean(progressColumn(data.columns))
  const menu = useMenu()
  const inGroup = (group: (typeof data.groups)[number]) => menu(() => groupMenu(group, !data.items.some((i) => i.groupId === group.id), data.groups.length === 1, actions))
  return (
    <div className="flex flex-col gap-7">
      {data.groups.map((group) => {
        const rows = items.filter((i) => i.groupId === group.id)
        if (searching && !rows.length) return null
        const states = rows.map((i) => itemProgress(data.columns, i))
        return (
          <section key={group.id} aria-label={group.name} onContextMenu={inGroup(group)} className="glass flex flex-col gap-2.5 px-3 pt-3 pb-1">
            <GroupHead group={group} states={states} canRemove={!searching && !rows.length && data.groups.length > 1} actions={actions} />
            <div className="overflow-x-auto">
              <table className="w-full border-separate border-spacing-0">
                <thead>
                  <tr className="text-sm text-soft">
                    <th scope="col" className={`h-[38px] w-2/5 ps-13 text-start font-normal ${line}`}>
                      Item
                    </th>
                    {data.columns.map((c) => (
                      <th
                        key={c.id}
                        scope="col"
                        dir="auto"
                        onContextMenu={menu(() => [
                          { label: 'Rename column', rename: { value: c.name, save: (name) => actions.renameColumn(c.id, name) } },
                          { label: 'Remove column', run: () => actions.removeColumn(c) },
                        ])}
                        style={{ width: `${60 / data.columns.length}%` }} className={`px-3 text-left font-normal whitespace-nowrap ${line}`}>
                        {c.name}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {rows.map((item, n) => (
                    <tr key={item.id} onContextMenu={menu(() => itemMenu(item, actions, onOpen))} className="group hover:bg-ink/5">
                      <th scope="row" className={`p-0 text-start font-normal ${line}`}>
                        <div className="flex min-w-64 items-center ps-0.5">
                          <SquareButton state={states[n]!} name={item.name} onTap={canTap ? () => actions.tapSquare(item) : undefined} />
                          <EditableText
                            data-menu
                            aria-label="Item name"
                            maxLength={200}
                            value={item.name}
                            onSave={(t) => t.trim() && actions.renameItem(item.id, t.trim())}
                            wrap
                            className={`min-h-11 w-0 flex-1 px-1 py-2.5 leading-6 font-medium ${states[n] === 'done' ? 'text-soft' : ''}`}
                          />
                          <button type="button" onClick={() => onOpen(item.id)} aria-label={`Open ${item.name}`} className="mx-2 h-8 rounded-[5px] border border-line px-2.5 text-sm text-soft">
                            Open
                          </button>
                        </div>
                      </th>
                      {data.columns.map((c) => (
                        <td key={c.id} className={`p-0 ${line}`}>
                          <Cell item={item} column={c} data={data} actions={actions} />
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
              <div className="sticky start-0 flex items-center">
                <span className="grid w-12 place-items-center text-soft">
                  <Plus />
                </span>
                <AddLine label={`Add an item to ${group.name}`} placeholder="Add an item, then press Enter" className="h-[46px] px-1" onAdd={(name) => actions.addItem(group.id, name)} />
              </div>
            </div>
          </section>
        )
      })}
    </div>
  )
}

export const table: View = { id: 'table', name: 'Table', Component: Table }
