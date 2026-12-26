import { useState } from 'react'
import type { BoardData, Item } from '../../shared/types'
import { AddLine } from '../../web/ui/fields'
import { Back } from '../../web/ui/icons'
import { itemMenu, useMenu } from '../../web/ui/menu'
import { progressText, SquareButton } from '../../web/ui/squares'
import { family } from '../columns/family'
import { itemProgress, progressColumn } from '../columns/registry'
import type { BoardActions } from '../views/contract'

interface Props {
  item: Item
  data: BoardData
  actions: BoardActions
  onOpen(itemId: string): void
  depth?: number
}

/** What an item holds: how much of it is done, its rows, and a line to add another. Nothing for a type that holds nothing. */
export function Inside({ item, data, actions, onOpen, depth = 0 }: Props) {
  const [open, setOpen] = useState(depth === 0)
  const menu = useMenu()
  const found = family(data.columns, data.items)
  const type = found?.typeOf(item)
  const kinds = found && type ? found.types.filter((t) => t.inside === type.id) : []
  if (!found || !kinds.length) return null
  const children = found.childrenOf(item)
  const tracked = Boolean(progressColumn(data.columns))
  const states = children.map((c) => itemProgress(data.columns, c))
  return (
    <div className="flex min-w-0 flex-col gap-1">
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="flex min-h-11 items-center gap-2 px-2 text-start text-sm text-soft">
        <span className={`flex-none ${open ? '-rotate-90' : 'rotate-180 rtl:rotate-0'}`}>
          <Back />
        </span>
        {tracked ? progressText(states) : `${children.length} inside`}
      </button>
      {tracked && children.length > 0 && (
        <span aria-hidden className="mx-2 h-1.5 overflow-hidden rounded-full bg-ink/10">
          <span className="block h-full bg-done" style={{ width: `${(states.filter((s) => s === 'done').length / states.length) * 100}%` }} />
        </span>
      )}
      {open && (
        <>
          {children.map((child, n) => (
            <div key={child.id} onContextMenu={menu(() => itemMenu(child, actions, onOpen))} className="flex min-w-0 flex-col">
              <div className="flex items-center gap-1">
                {tracked && <SquareButton state={states[n]!} name={child.name} onTap={() => actions.tapSquare(child)} />}
                <button type="button" onClick={() => onOpen(child.id)} className="min-h-11 min-w-0 flex-1 px-1 py-2 text-start">
                  <span dir="auto" className={`block wrap-anywhere ${states[n] === 'done' ? 'text-soft line-through' : ''}`}>
                    {child.name}
                  </span>
                </button>
              </div>
              {found.types.some((t) => t.inside === found.typeOf(child)!.id) && (
                <div className="ps-5">
                  <Inside item={child} data={data} actions={actions} onOpen={onOpen} depth={depth + 1} />
                </div>
              )}
            </div>
          ))}
          {kinds.map((kind) => (
            <div key={kind.id} className="flex">
              <AddLine
                label={`Add ${kind.name.toLowerCase()} to ${item.name}`}
                placeholder={`Add ${kind.name.toLowerCase()}`}
                className="h-11 !rounded-full bg-ink/8 px-4"
                onAdd={(name) => actions.addItem(item.groupId, name, { [found.column.id]: { type: kind.id, parent: item.id } })}
              />
            </div>
          ))}
        </>
      )}
    </div>
  )
}
