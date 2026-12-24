import { itemProgress, progressColumn } from '../../../blocks/columns/registry'
import { Cell } from '../../../blocks/columns/ui-registry'
import { LIMITS } from '../../../shared/api'
import type { BoardData, Item } from '../../../shared/types'
import { EditableNotes, EditableText } from '../../ui/fields'
import { Panel } from '../../ui/overlays'
import { SquareButton } from '../../ui/squares'
import type { AllBoardActions } from './use-board'

/** Everything about one item. */
export function ItemPanel({ data, item, actions, onClose }: { data: BoardData; item: Item; actions: AllBoardActions; onClose(): void }) {
  const label = 'text-sm text-soft'
  return (
    <Panel
      label={item.name}
      onClose={onClose}
      head={
        <div className="-ms-1.5 flex items-center gap-2">
          <SquareButton size={34} state={itemProgress(data.columns, item)} name={item.name} onTap={progressColumn(data.columns) && (() => actions.tapSquare(item))} />
          <EditableText aria-label="Item name" maxLength={200} value={item.name} onSave={(t) => t.trim() && actions.renameItem(item.id, t.trim())} className="h-11 flex-1 text-xl font-semibold" />
        </div>
      }
    >
      {data.columns.map((c) => (
        <div key={c.id} className="flex flex-col gap-1.5">
          <span dir="auto" className={label}>
            {c.name}
          </span>
          <Cell big item={item} column={c} actions={actions} />
        </div>
      ))}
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
        className="h-11 self-start text-soft underline"
        onClick={() => {
          onClose()
          actions.removeItem(item)
        }}
      >
        Delete item
      </button>
    </Panel>
  )
}
