// An app's values and totals, worked out again after every change, and the way to run its actions.
import { useEffect, useMemo, useRef, useState } from 'react'
import type { ReactApp } from '../../shared/mini-app'
import type { BoardData } from '../../shared/types'
import { useRates } from '../columns/ui-registry'
import type { Change } from '../views/contract'
import { openFunctions, runFunction, usesRates, valuesOf, workedColumns, workedKeys, type Functions, type Sources, type Values } from './functions'

export interface Worked {
  /** The board as a page gets it, with a column for each value function. */
  data: Pick<BoardData, 'columns' | 'items'> & { totals?: Record<string, unknown> }
  keys: Record<string, string>
  problems: string[]
  run(name: string, input: unknown): Promise<{ title: string; changes: Change[] }>
}

function combine(app: ReactApp, data: BoardData, made: Values): Omit<Worked, 'run'> {
  const computed = workedColumns(app)
  const items = data.items.map((item) => ({
    ...item,
    values: { ...item.values, ...Object.fromEntries(computed.flatMap((c) => (made.values[c.id.slice(3)]?.[item.id] === undefined ? [] : [[c.id, made.values[c.id.slice(3)]![item.id]]]))) },
  }))
  return { data: { columns: [...data.columns, ...computed], items, totals: made.totals }, keys: { ...app.keys, ...workedKeys(app) }, problems: made.problems }
}

/** Undefined until the first values are there. An app without functions gets the board as it is. */
export function useFunctions(app: ReactApp, data: BoardData, sources: Sources = {}): Worked | undefined {
  const [made, setMade] = useState<Omit<Worked, 'run'>>()
  const now = useRef({ app, data, sources })
  now.current = { app, data, sources }
  // What the addresses answered changes rarely, but can be big: compared once for each new answer.
  const read = useMemo(() => JSON.stringify(sources), [sources])
  const box = useRef<{ fns: Functions; js: Promise<string>; work(): void }>(undefined)
  const code = app.functions?.code
  const known = useRates(usesRates(code))
  const shape = JSON.stringify([app.keys, app.functions?.list])
  // The draft's lists are new on every render, so the board is compared by what is in it.
  // shortcut: values that use "today" are not worked out again at midnight until something changes.
  const stamp = useMemo(() => (code === undefined ? '' : JSON.stringify([data.columns, data.items])), [code, data.columns, data.items])

  useEffect(() => {
    if (code === undefined) return
    const fns = openFunctions()
    const js = import('./compile').then((c) => c.compileFunctions(code))
    js.catch(() => {})
    let gone = false
    let busy = false
    let again = false
    // One run at a time: what changed during it is worked out once, from the newest board.
    const work = async () => {
      again = true
      if (busy) return
      busy = true
      while (again && !gone) {
        again = false
        const { app, data, sources } = now.current
        const values = await js.then((js) => valuesOf(fns, app, js, data, undefined, sources)).catch((error: Error): Values => ({ values: {}, totals: {}, problems: [`The app's functions do not work: ${error.message}`] }))
        if (!gone) setMade(combine(app, data, values))
      }
      busy = false
    }
    box.current = { fns, js, work: () => void work() }
    return () => {
      gone = true
      fns.close()
    }
  }, [code, shape])
  useEffect(() => {
    if (stamp) box.current?.work()
  }, [stamp, shape, read, known])

  const run: Worked['run'] = async (name, input) => {
    const { app, data, sources } = now.current
    const f = app.functions?.list.find((x) => x.name === name && x.kind === 'action')
    if (!f || !box.current) throw new Error(`There is no action "${name}"`)
    try {
      const { fns, js } = box.current
      return { title: f.title, changes: await runFunction(fns, app, await js, data, f, { input, sources }) }
    } catch (error) {
      throw new Error(`${f.title} does not work: ${(error as Error).message}`)
    }
  }
  if (code === undefined) return { data, keys: app.keys, problems: [], run }
  return made && { ...made, run }
}
