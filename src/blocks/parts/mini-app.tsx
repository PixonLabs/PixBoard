import { useDeferredValue, useState } from 'react'
import type { MiniApp } from '../../shared/mini-app'
import type { BoardData } from '../../shared/types'
import { cellText } from '../columns/registry'
import type { BoardActions } from '../views/contract'
import { ShowPart } from './registry'

/** A mini app: its screens as tabs, and the parts of the chosen one. */
export function MiniAppView({ app, data, actions, onOpen }: { app: MiniApp; data: BoardData; actions: BoardActions; onOpen(itemId: string): void }) {
  const [screenId, setScreen] = useState(app.screens[0]!.id)
  const [query, setQuery] = useState('')
  const [groupBy, setGroupBy] = useState<Record<string, string>>({})
  const wanted = useDeferredValue(query.trim().toLowerCase())
  const screen = app.screens.find((s) => s.id === screenId) ?? app.screens[0]!
  const items = wanted
    ? data.items.filter((i) => [i.name, i.notes, ...data.columns.map((c) => cellText(c, i.values[c.id]))].some((t) => t.toLowerCase().includes(wanted)))
    : data.items
  return (
    <div className="flex min-w-0 flex-col gap-4">
      {app.screens.length > 1 && (
        <div role="group" aria-label="Screens" className="glass flex w-fit max-w-full gap-1 overflow-x-auto p-1">
          {app.screens.map((s) => (
            <button key={s.id} type="button" aria-pressed={s === screen} onClick={() => setScreen(s.id)} className="h-10 flex-none rounded-full px-4 font-medium aria-pressed:bg-ink aria-pressed:text-card">
              {s.name}
            </button>
          ))}
        </div>
      )}
      {screen.parts.map((id) => (
        <ShowPart
          key={`${screen.id}/${id}`}
          id={id}
          data={data}
          items={items}
          actions={actions}
          onOpen={onOpen}
          onScreen={setScreen}
          query={query}
          setQuery={setQuery}
          groupBy={groupBy}
          setGroupBy={(part, column) => setGroupBy((g) => ({ ...g, [part]: column }))}
          part={(partId) => app.parts.find((p) => p.id === partId)}
        />
      ))}
    </div>
  )
}
