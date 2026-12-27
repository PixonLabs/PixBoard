import { useDeferredValue, useState } from 'react'
import type { MiniApp } from '../../shared/mini-app'
import type { BoardData } from '../../shared/types'
import type { BoardActions } from '../views/contract'
import { adding, narrow, search } from './data'
import { ShowPart } from './registry'
import { Tabs } from './tabs'

interface View {
  groupBy: Record<string, string>
  hidden: Record<string, string[]>
  /** By screen. */
  filters: Record<string, Record<string, string[]>>
}
const EMPTY: View = { groupBy: {}, hidden: {}, filters: {} }

/** A mini app: its screens as tabs, and the parts of the chosen one. */
export function MiniAppView({ app, data, actions, onOpen }: { app: MiniApp; data: BoardData; actions: BoardActions; onOpen(itemId: string): void }) {
  const [screenId, setScreen] = useState(app.screens[0]!.id)
  const [query, setQuery] = useState('')
  // What was last grouped, hidden and filtered stays on this device.
  const key = `view:${data.board.id}:${app.name}`
  const [view, setView] = useState<View>(() => {
    try {
      return { ...EMPTY, ...(JSON.parse(localStorage.getItem(key) ?? '{}') as Partial<View>) }
    } catch {
      return EMPTY
    }
  })
  const change = (next: (v: View) => View) =>
    setView((v) => {
      const changed = next(v)
      localStorage.setItem(key, JSON.stringify(changed))
      return changed
    })
  const wanted = useDeferredValue(query.trim().toLowerCase())
  const screen = app.screens.find((s) => s.id === screenId) ?? app.screens[0]!
  const filters = view.filters[screen.id] ?? {}
  const found = search(data.items, data.columns, wanted)
  // Only while the screen has a filters part, so nothing stays hidden with no way to see why.
  const filtering = screen.parts.flatMap((id) => app.parts.find((p) => p.id === id) ?? []).some((p) => p.type === 'filters' || (p.type === 'row' && p.parts.some((c) => app.parts.find((x) => x.id === c)?.type === 'filters')))
  const items = filtering ? narrow(found, data.columns, filters, { all: data.items }) : found
  return (
    <div className="flex min-w-0 flex-col gap-4">
      <Tabs screens={app.screens} current={screen.id} onPick={setScreen} />
      {screen.parts.map((id) => (
        <ShowPart
          key={`${screen.id}/${id}`}
          id={id}
          data={data}
          items={items}
          actions={adding(actions, data.columns, data.items, filtering ? filters : {})}
          onOpen={onOpen}
          onScreen={setScreen}
          query={query}
          setQuery={setQuery}
          groupBy={view.groupBy}
          setGroupBy={(part, column) => change((v) => ({ ...v, groupBy: { ...v.groupBy, [part]: column } }))}
          filters={filtering ? filters : {}}
          setFilters={(next) => change((v) => ({ ...v, filters: { ...v.filters, [screen.id]: next } }))}
          hidden={view.hidden}
          setHidden={(part, keys) => change((v) => ({ ...v, hidden: { ...v.hidden, [part]: keys } }))}
          part={(partId) => app.parts.find((p) => p.id === partId)}
        />
      ))}
    </div>
  )
}
