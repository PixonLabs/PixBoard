// Requests to the model that are on their way. They live here, not in the chat screen, so leaving it does not drop them.
import { useSyncExternalStore } from 'react'
import { AiError } from '../../../shared/ai-swap'
import type { Source } from '../board/use-sources'
import type { Pending, Said, Saved, Step } from './use-draft'

/** What the person had typed, to hand back when an edit does not go through. */
export interface Typed {
  text: string
  editing?: number
  quote?: string
}

export interface Run {
  /** Which run this is: its object changes as it goes. */
  id: object
  working: boolean
  started: number
  steps: Step[]
  problem: string
  /** The chat as it will be, while an earlier message is asked again. */
  pending?: Said[]
  typed?: Typed
  data?: Pending
  /** The steps so far. */
  card?: { data?: string; functions?: string; page?: string }
  /** The run waits for the person: may the app read these addresses? */
  ask?: { sources: Source[]; answer(yes: boolean): void }
}

const runs = new Map<string, Run>()
const listeners = new Set<() => void>()
const set = (key: string, run?: Run) => {
  if (run) runs.set(key, run)
  else runs.delete(key)
  listeners.forEach((tell) => tell())
}

export const runOf = (key: string) => runs.get(key)
export const editRun = (key: string, change: (p: Pending) => Pending) => {
  const run = runs.get(key)
  if (run?.data) set(key, { ...run, data: change(run.data) })
}
export const useRun = (key: string) =>
  useSyncExternalStore(
    (tell) => {
      listeners.add(tell)
      return () => void listeners.delete(tell)
    },
    () => runs.get(key),
  )

/** Forgets a run. One that is still on its way is stopped: its answer is thrown away. */
export const endRun = (key: string) => {
  const waiting = runs.get(key)?.ask
  set(key)
  // After the run is gone, so that the stopped turn changes nothing.
  waiting?.answer(false)
}

export interface Telling {
  step(line: string): void
  show(next: Pick<Run, 'data' | 'card'>): void
  took(): number
  steps: Step[]
  /** Asks the person in the chat, also when they come back to it later. */
  allow(sources: Source[]): Promise<boolean>
}

/**
 * Asks in the background. `ask` gives what the answer does to the draft, which is saved under `key`
 * whether or not the chat is open.
 */
export async function startRun(key: string, from: Pick<Run, 'pending' | 'typed'>, ask: (telling: Telling) => Promise<(s: Saved, data?: Pending) => Saved>) {
  const started = Date.now()
  const took = () => Math.round((Date.now() - started) / 1000)
  const steps: Step[] = []
  const id = {}
  set(key, { ...from, id, working: true, started, steps: [], problem: '' })
  const current = () => runs.get(key)?.id === id
  const change = (next: Partial<Run>) => current() && set(key, { ...runs.get(key)!, ...next })
  const step = (text: string) => {
    if (!current()) return
    steps.push({ at: took(), text })
    change({ steps: [...steps] })
  }
  const allow = (sources: Source[]) =>
    new Promise<boolean>((done) => {
      if (!current()) return done(false)
      change({
        ask: {
          sources,
          answer(yes) {
            change({ ask: undefined })
            done(yes)
          },
        },
      })
    })
  try {
    const apply = await ask({ step, show: change, took, steps, allow })
    if (!current()) return
    // A thrown-away draft has nothing to change.
    const saved = localStorage.getItem(key)
    if (saved) localStorage.setItem(key, JSON.stringify(apply(JSON.parse(saved) as Saved, runs.get(key)!.data)))
    change({ working: false, steps: [], pending: undefined, typed: undefined, data: undefined, card: undefined })
  } catch (error) {
    if (!current()) return
    console.error(error)
    change({ working: false, pending: undefined, data: undefined, card: undefined, problem: error instanceof AiError ? error.message : 'That didn’t work. Nothing changed.' })
  }
}
