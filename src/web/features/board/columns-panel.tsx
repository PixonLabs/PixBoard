import { columnTypes } from '../../../blocks/columns/registry'
import type { BoardData } from '../../../shared/types'
import { EditableText } from '../../ui/fields'
import { Close } from '../../ui/icons'
import { Panel } from '../../ui/overlays'
import type { AllBoardActions } from './use-board'

/** Plug columns in and take them out. */
export function ColumnsPanel({ data, actions, onClose, onRemoveBoard }: { data: BoardData; actions: AllBoardActions; onClose(): void; onRemoveBoard(): void }) {
  return (
    <Panel label="Columns on this board" onClose={onClose} head={<h2 className="text-xl font-semibold">Columns on this board</h2>}>
      <ul>
        {data.columns.map((c) => (
          <li key={c.id} className="flex items-center border-b border-line">
            <EditableText aria-label="Column name" maxLength={200} value={c.name} onSave={(t) => t.trim() && actions.renameColumn(c.id, t.trim())} className="h-11 flex-1 font-medium" />
            <button type="button" onClick={() => actions.removeColumn(c)} aria-label={`Remove ${c.name}`} className="grid size-11 flex-none place-items-center text-soft">
              <Close />
            </button>
          </li>
        ))}
        {!data.columns.length && <li className="text-soft">No columns yet. Add the first one below.</li>}
      </ul>
      <h3 className="text-[17px] font-semibold">Add a column</h3>
      <div className="grid grid-cols-2 gap-2">
        {columnTypes.map((t) => (
          <button key={t.id} type="button" onClick={() => actions.addColumn(t.id)} className="flex min-h-19 flex-col gap-1 rounded-[5px] bg-ground p-3">
            <span className="font-semibold">{t.name}</span>
            <span className="text-[13px] text-soft">{t.hint}</span>
          </button>
        ))}
      </div>
      <button type="button" onClick={onRemoveBoard} className="h-11 self-start text-soft underline">
        Delete this board
      </button>
    </Panel>
  )
}
