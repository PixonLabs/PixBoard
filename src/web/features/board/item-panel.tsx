import { itemProgress, progressColumn } from '../../../blocks/columns/registry'
import { Cell, RatesNote } from '../../../blocks/columns/ui-registry'
import { Inside } from '../../../blocks/parts/inside'
import { LIMITS } from '../../../shared/api'
import type { BoardData, Item } from '../../../shared/types'
import { EditableNotes, EditableText } from '../../ui/fields'
import { Panel } from '../../ui/overlays'
import { SquareButton } from '../../ui/squares'
import type { AllBoardActions } from './use-board'

/** Everything about one item. */
export function ItemPanel({ data, item, actions, onClose, onOpen }: { data: BoardData; item: Item; actions: AllBoardActions; onClose(): void; onOpen(itemId: string): void }) {
  const label = 'text-sm text-soft'
  return (
    <Panel
      label={item.name}
      onClose={onClose}
      head={
        <div className="-ms-1.5 flex items-start gap-2">
          <SquareButton size={34} state={itemProgress(data.columns, item)} name={item.name} onTap={progressColumn(data.columns) && (() => actions.tapSquare(item))} />
          <EditableText aria-label="Item name" maxLength={200} value={item.name} onSave={(t) => t.trim() && actions.renameItem(item.id, t.trim())} wrap className="min-h-11 flex-1 py-2 text-xl leading-7 font-semibold" />
        </div>
      }
    >
      {data.columns.map((c) => (
        <div key={c.id} className="flex flex-col gap-1.5">
          <span dir="auto" className={label}>
            {c.name}
          </span>
          <Cell big item={item} column={c} data={data} actions={actions} />
        </div>
      ))}
      <RatesNote columns={data.columns} />
      <Inside item={item} data={data} actions={actions} onOpen={onOpen} />
      {data.groups.length > 1 && (
        <label className="flex flex-col gap-1.5">
          <span className={label}>Group</span>
          <select value={item.groupId} onChange={(e) => actions.moveItem(item.id, e.target.value)} className="h-11 rounded bg-ground px-3">
            {data.groups.map((g) => (
              <option key={g.id} value={g.id}>
                {g.name}
              </option>
            ))}
          </select>
        </label>
      )}
      <label className="flex flex-col gap-1.5">
        <span className={label}>Notes</span>
        <EditableNotes key={item.id} value={item.notes} maxLength={LIMITS.notes} onSave={(t) => actions.saveNotes(item.id, t)} />
      </label>
      <button
        type="button"
        className="h-11 flex-none self-start text-soft underline"
        onClick={() => {
          onClose()
          actions.removeItem(item)
        }}
      >
        Delete item
      </button>
      {/* Fields save as you leave them, and pressing this leaves them. It stays in sight on a short screen. */}
      <div className="sticky bottom-0 -mt-2 -mb-8 flex flex-none flex-col bg-card pt-3 pb-4 md:-bottom-8 md:pb-6">
        <button type="button" onClick={onClose} className="h-11 flex-none rounded-full bg-accent text-center font-semibold text-on-accent">
          Save
        </button>
      </div>
    </Panel>
  )
}
