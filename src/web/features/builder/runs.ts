// Requests to the model that are on their way. They live here, not in the chat screen, so leaving it does not drop them.
import { useSyncExternalStore } from 'react'
import { AiError } from '../../../shared/ai-swap'
import type { Said, Saved, Step } from './use-draft'

/** What the person had typed, to hand back when an edit does not go through. */
export interface Typed {
  text: string
  editing?: number
  quote?: string
}

export interface Run {
  working: boolean
  started: number
  steps: Step[]
  problem: string
  /** The chat as it will be, while an earlier message is asked again. */
  pending?: Said[]
  typed?: Typed
}

const runs = new Map<string, Run>()
const listeners = new Set<() => void>()
const set = (key: string, run?: Run) => {
  if (run) runs.set(key, run)
  else runs.delete(key)
  listeners.forEach((tell) => tell())
}

export const runOf = (key: string) => runs.get(key)
export const useRun = (key: string) =>
  useSyncExternalStore(
    (tell) => {
      listeners.add(tell)
      return () => void listeners.delete(tell)
    },
    () => runs.get(key),
  )

/** Forgets a run. One that is still on its way is stopped: its answer is thrown away. */
export const endRun = (key: string) => set(key)

/**
 * Asks in the background. `ask` gives what the answer does to the draft, which is saved under `key`
 * whether or not the chat is open.
 */
export async function startRun(key: string, from: Pick<Run, 'pending' | 'typed'>, ask: (step: (line: string) => void, took: () => number, steps: Step[]) => Promise<(s: Saved) => Saved>) {
  const started = Date.now()
  const took = () => Math.round((Date.now() - started) / 1000)
  const steps: Step[] = []
  let mine: Run = { ...from, working: true, started, steps: [], problem: '' }
  set(key, mine)
  const current = () => runs.get(key) === mine
  const change = (next: Partial<Run>) => set(key, (mine = { ...mine, ...next }))
  const step = (text: string) => {
    if (!current()) return
    steps.push({ at: took(), text })
    change({ steps: [...steps] })
  }
  try {
    const apply = await ask(step, took, steps)
    if (!current()) return
    // A thrown-away draft has nothing to change.
    const saved = localStorage.getItem(key)
    if (saved) localStorage.setItem(key, JSON.stringify(apply(JSON.parse(saved) as Saved)))
    change({ working: false, steps: [], pending: undefined, typed: undefined })
  } catch (error) {
    if (!current()) return
    console.error(error)
    change({ working: false, pending: undefined, problem: error instanceof AiError ? error.message : 'That didn’t work. Nothing changed.' })
  }
}
