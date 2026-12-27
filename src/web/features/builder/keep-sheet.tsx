import { useState } from 'react'
import { findColumnType } from '../../../blocks/columns/registry'
import type { Column } from '../../../shared/types'
import { Panel } from '../../ui/overlays'
import type { Thing } from '../board/allowed'
import { ThingWords } from '../board/use-rules'

export interface Changes {
  added: Column[]
  renamed: { column: Column; from: string }[]
  removed: Column[]
}

export function changesBetween(before: Column[], after: Column[]): Changes {
  return {
    added: after.filter((c) => !before.some((b) => b.id === c.id)),
    renamed: after.flatMap((c) => {
      const from = before.find((b) => b.id === c.id)?.name
      return from !== undefined && from !== c.name ? [{ column: c, from }] : []
    }),
    removed: before.filter((b) => !after.some((c) => c.id === b.id)),
  }
}

const options = (c: Column) => ((c.settings as { options?: { name: string }[] }).options ?? []).map((o) => o.name).join(', ')

/** What the board gets, before it gets it. A rename or a removal needs its own tick. */
export function KeepSheet({ changes, things, items, samples, busy, newBoard, onKeep, onClose }: { changes: Changes; things: Thing[]; items: number; samples: boolean; busy: boolean; newBoard: boolean; onKeep(agreed: Set<string>, addItems: boolean, off: Set<string>): void; onClose(): void }) {
  const [agreed, setAgreed] = useState(new Set<string>())
  const [addItems, setAddItems] = useState(true)
  /** Rules and addresses the person took the tick off. */
  const [off, setOff] = useState(new Set<string>())
  const tick = (id: string) => setAgreed((a) => new Set(a.has(id) ? [...a].filter((x) => x !== id) : [...a, id]))
  const row = 'flex min-h-11 flex-none items-center gap-3 rounded-xl border border-line px-3 py-2'
  const ask = (id: string, text: string) => (
    <label key={id} className={row}>
      <input type="checkbox" checked={agreed.has(id)} onChange={() => tick(id)} className="size-5 accent-mark" />
      <span dir="auto">{text}</span>
    </label>
  )
  return (
    <Panel label="Keep this app" onClose={onClose} head={<h2 className="text-xl font-semibold">Keep this app?</h2>}>
      {changes.added.length > 0 && <p>{newBoard ? 'Your new board gets' : 'The board gets'} these columns:</p>}
      {changes.added.map((c) => (
        <p key={c.id} className={`${row} justify-between`}>
          <span dir="auto" className="font-semibold">
            {c.name}
          </span>
          <span className="truncate text-soft">{options(c) || findColumnType(c.type)?.name}</span>
        </p>
      ))}
      {(changes.renamed.length > 0 || changes.removed.length > 0) && <p>Tick what you also agree to:</p>}
      {changes.renamed.map(({ column, from }) => ask(column.id, `Rename "${from}" to "${column.name}"`))}
      {changes.removed.map((c) => ask(c.id, `Remove the column "${c.name}"`))}
      {items > 0 && (
        <label className={row}>
          <input type="checkbox" checked={addItems} onChange={() => setAddItems(!addItems)} className="size-5 accent-mark" />
          <span>
            Add the {items === 1 ? 'item' : `${items} items`} from your message
          </span>
        </label>
      )}
      {newBoard && <p className="text-soft">Items you added stay.{samples && ` The samples are removed${changes.added.some((c) => c.type === 'level') ? ', except the ones that hold your items' : ''}.`}</p>}
      {things.length > 0 && <p>This app may do these by itself:</p>}
      {things.map((t) => (
        <label key={t.id} className={row}>
          <input type="checkbox" checked={!off.has(t.id)} onChange={(e) => setOff((o) => new Set(e.target.checked ? [...o].filter((x) => x !== t.id) : [...o, t.id]))} className="size-5 flex-none accent-mark" />
          <ThingWords thing={t} />
        </label>
      ))}
      <button type="button" disabled={busy} onClick={() => onKeep(agreed, addItems, off)} className="h-12 flex-none rounded-full bg-accent text-center font-semibold text-on-accent disabled:opacity-60">
        Keep
      </button>
      <button type="button" onClick={onClose} className="h-11 flex-none text-center font-semibold">
        Back to the preview
      </button>
    </Panel>
  )
}
