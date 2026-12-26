import { useEffect, useState } from 'react'
import type { Item } from '../../shared/types'
import { Panel } from '../../web/ui/overlays'
import type { BoardActions } from '../views/contract'

const link = 'h-11 px-2 font-semibold underline'

/** The board's deleted items: put back, or delete for good after a second tap. */
export function TrashPanel({ actions, onClose }: { actions: BoardActions; onClose(): void }) {
  const [items, setItems] = useState<Item[]>()
  const [failed, setFailed] = useState(false)
  /** The item that waits for its second tap, or 'all'. */
  const [sure, setSure] = useState('')
  useEffect(() => {
    actions.trash().then(setItems, () => setFailed(true))
    // Read once when it opens. After that this list is changed here.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])
  const drop = (ids: string[]) => setItems((list) => list?.filter((i) => !ids.includes(i.id)))
  const purge = (ids: string[]) =>
    actions.purge(ids).then(
      () => drop(ids),
      () => setFailed(true),
    )
  return (
    <Panel label="Trash" onClose={onClose} head={<h2 className="text-xl font-semibold">Trash</h2>}>
      {failed && <p role="alert">That did not work. Close this and try again.</p>}
      {!items && !failed && <p className="text-soft">Loading…</p>}
      {items && !items.length && <p className="text-soft">The trash is empty.</p>}
      <ul className="flex flex-col gap-2 empty:hidden">
        {items?.map((item) => (
          <li key={item.id} className="rounded-2xl border border-line px-3 py-1">
            <p dir="auto" className="pt-1.5 font-medium wrap-anywhere">
              {item.name}
            </p>
            <div className="flex flex-wrap gap-x-2">
              <button
                type="button"
                className={link}
                onClick={() => {
                  actions.restore(item)
                  drop([item.id])
                }}
              >
                Restore
              </button>
              <button type="button" className={link} onClick={() => (sure === item.id ? void purge([item.id]) : setSure(item.id))}>
                {sure === item.id ? 'Tap again to delete for good' : 'Delete for good'}
              </button>
            </div>
          </li>
        ))}
      </ul>
      {!!items?.length && (
        <button type="button" className={`${link} flex-none self-start`} onClick={() => (sure === 'all' ? void purge(items.map((i) => i.id)) : setSure('all'))}>
          {sure === 'all' ? `Tap again to delete all ${items.length} for good` : 'Empty the trash'}
        </button>
      )}
    </Panel>
  )
}
