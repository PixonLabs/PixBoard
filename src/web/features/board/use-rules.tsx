// Rules: functions that run by themselves after a change the person made. Their own changes start no rule.
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { followed } from '../../../blocks/columns/family'
import { findColumnType, progressColumn } from '../../../blocks/columns/registry'
import { read } from '../../../blocks/pages/cells'
import { openFunctions, runFunction, trashCount, usesRates, type Functions } from '../../../blocks/pages/functions'
import { TrashAsk } from '../../../blocks/parts/locked'
import type { BoardActions } from '../../../blocks/views/contract'
import type { AppFunction, ReactApp } from '../../../shared/mini-app'
import type { BoardData, Item } from '../../../shared/types'
import { useToast } from '../../ui/overlays'
import { useRates } from '../../../blocks/columns/ui-registry'
import { answer, every, isAllowed, isOff, ran, ruleThing, toAsk, type Thing } from './allowed'
import * as to from './changes'
import { sourcesOf } from './use-sources'

export interface RuledApp {
  id: string
  app: ReactApp
  /** Whether the person let it read this address. */
  mayRead(url: string): boolean
}

/** An address in full, with the host standing out: the person reads it before agreeing. */
export function Address({ url }: { url: string }) {
  const { hostname, pathname, search } = new URL(url)
  return (
    <span dir="ltr" className="wrap-anywhere">
      <b>{hostname}</b>
      {pathname === '/' && !search ? '' : pathname + search}
    </span>
  )
}

export function ThingWords({ thing }: { thing: Thing }) {
  return (
    <span dir="auto" className="min-w-0 wrap-anywhere">
      {thing.source ? (
        <>
          {thing.source.about}: reads <Address url={thing.source.url} /> {every(thing.source.every)}
        </>
      ) : (
        thing.label
      )}
    </span>
  )
}

interface Happened {
  before: Item | null
  after: Item
  /** The columns whose value changed. */
  columns: string[]
}

/** The actions for the person's own changes: each also runs the rules it matches. `ask`: only rules agreed to on this device. */
export function useRules<A extends BoardActions>(data: BoardData, actions: A, apps: RuledApp[], ask: boolean): { actions: A; dialog: ReactNode } {
  const toast = useToast()
  const [trash, setTrash] = useState<{ count: number; yes: () => void }>()
  const now = useRef({ data, actions, apps })
  now.current = { data, actions, apps }
  const open = useRef(new Map<string, { fns: Functions; code: string; js: Promise<string> }>())
  const queue = useRef<Promise<unknown>>(Promise.resolve())
  useEffect(
    () => () => {
      for (const { fns } of open.current.values()) fns.close()
      open.current.clear()
    },
    [],
  )

  useRates(apps.some((a) => usesRates(a.app.functions?.code)))
  const one = async ({ id: appId, app, mayRead }: RuledApp, f: AppFunction, { before, after, columns }: Happened) => {
    try {
      let made = open.current.get(appId)
      if (made?.code !== app.functions!.code) {
        made?.fns.close()
        const code = app.functions!.code
        made = { fns: openFunctions(), code, js: import('../../../blocks/pages/compile').then((c) => c.compileFunctions(code)) }
        open.current.set(appId, made)
      }
      const d = now.current.data
      const found = d.items.find((i) => i.id === after.id)
      // The screen may not have caught up with the change yet: what changed is laid over what it has.
      const item = found && before ? { ...found, values: { ...found.values, ...Object.fromEntries(columns.map((c) => [c, after.values[c]])) } } : (found ?? after)
      const board = { ...d, items: found ? d.items.map((i) => (i === found ? item : i)) : [...d.items, item] }
      const { data: sources } = await sourcesOf(app.sources ?? [], mayRead)
      const changes = await runFunction(made.fns, app, await made.js, board, f, { item: item.id, before, sources })
      if (ask) ran(appId, f.name, true)
      if (!changes.length) return
      const go = () => now.current.actions.applyChanges(changes, f.title, true)
      const count = trashCount(changes, board)
      if (count > 1) setTrash({ count, yes: go })
      else go()
    } catch (error) {
      console.error(error)
      // The preview asks for nothing, so it counts nothing either.
      const off = ask && ran(appId, f.name, false)
      toast({ text: off ? `${f.title} failed 3 times, so it is off. Open the app to allow it again.` : `${f.title} does not work: ${(error as Error).message}` })
    }
  }

  const fire = (happened: Happened[]) => {
    for (const ruled of now.current.apps) {
      const { id, app } = ruled
      for (const f of app.functions?.list ?? []) {
        if (f.kind !== 'rule' || (ask && (!isAllowed(id, ruleThing(f)) || isOff(id, f.name)))) continue
        for (const h of happened) {
          const hit = f.on?.some((word) => (h.before ? h.columns.includes(app.keys[word]!) : word === 'add'))
          if (hit) queue.current = queue.current.then(() => one(ruled, f, h))
        }
      }
    }
  }

  /** What a value set by the person changes, also what status takes with it. */
  const changed = (itemId: string, columnId: string, value: unknown): Happened[] => {
    const { columns, items } = now.current.data
    const column = columns.find((c) => c.id === columnId)
    const cells: [string, unknown][] = [[itemId, value], ...followed(columns, items, itemId, columnId, value)]
    return cells.flatMap(([id, v]) => {
      const before = items.find((i) => i.id === id)
      if (!before) return []
      const after = to.setCell(id, columnId, v)(now.current.data).items.find((i) => i.id === id)!
      const same = JSON.stringify(read(column, before, items)) === JSON.stringify(read(column, after, items))
      return same ? [] : [{ before, after, columns: [columnId] }]
    })
  }

  const ruled = useMemo<A>(
    () => ({
      ...actions,
      setValue(itemId: string, columnId: string, value: unknown) {
        const happened = changed(itemId, columnId, value)
        actions.setValue(itemId, columnId, value)
        fire(happened)
      },
      tapSquare(item: Item) {
        const { columns, items } = now.current.data
        const column = progressColumn(columns)
        const at = items.find((i) => i.id === item.id)
        const happened = column && at ? changed(item.id, column.id, findColumnType(column.type)!.progress!.next(at.values[column.id] ?? null, column.settings)) : []
        actions.tapSquare(item)
        fire(happened)
      },
      addItem(groupId: string, name: string, values: Record<string, unknown> = {}) {
        const id = actions.addItem(groupId, name, values)
        fire([{ before: null, after: { id, groupId, name, notes: '', position: 'a0', values }, columns: [] }])
        return id
      },
    }),
    [actions],
  )
  return { actions: ruled, dialog: trash && <TrashAsk ask={trash} onClose={() => setTrash(undefined)} /> }
}

/** Shown above an app that wants to do things by itself. */
export function AllowBox({ appId, app, onAnswer }: { appId: string; app: ReactApp; onAnswer(): void }) {
  const [off, setOff] = useState<string[]>([])
  const things = toAsk(appId, app)
  if (!things.length) return null
  const done = (ticked: boolean) => {
    const yes = ticked ? things.filter((t) => !off.includes(t.id)) : []
    answer(appId, yes, things.filter((t) => !yes.includes(t)))
    onAnswer()
  }
  return (
    <section aria-label="Allow this app" className="glass flex flex-none flex-col items-start gap-2 p-4">
      <p>This app may do these by itself:</p>
      {things.map((t) => (
        <label key={t.id} className="flex min-h-11 items-center gap-3">
          <input type="checkbox" className="size-5 flex-none" checked={!off.includes(t.id)} onChange={(e) => setOff((list) => (e.target.checked ? list.filter((x) => x !== t.id) : [...list, t.id]))} />
          <ThingWords thing={t} />
        </label>
      ))}
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={() => done(true)} className="h-11 rounded-full bg-accent px-5 font-semibold text-on-accent">
          Allow
        </button>
        <button type="button" onClick={() => done(false)} className="h-11 rounded-full border border-line px-5 font-semibold">
          Not now
        </button>
      </div>
    </section>
  )
}
