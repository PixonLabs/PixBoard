// Merges the AI models of this device with the copy in the person's Drive. The newer change wins.
import type { AiNative, KeyedModel } from './ai'

/** When things last changed. Without it a removed model would come back from the other device. */
export interface ModelTimes {
  /** By model id. */
  at: Record<string, number>
  removed: Record<string, number>
  order: number
}

export interface ModelFile {
  format: 1
  models: KeyedModel[]
  times: ModelTimes
}

export const NO_TIMES: ModelTimes = { at: {}, removed: {}, order: 0 }

const newest = (a: Record<string, number>, b: Record<string, number>) => {
  const out = { ...b }
  for (const [id, at] of Object.entries(a)) out[id] = Math.max(at, out[id] ?? 0)
  return out
}

/** `theirs` wins a tie, so a second device takes the first one's order. */
export function mergeModels(mine: ModelFile, theirs: ModelFile): ModelFile {
  const at = newest(mine.times.at, theirs.times.at)
  const removed = newest(mine.times.removed, theirs.times.removed)
  const found = new Map(theirs.models.map((m) => [m.id, m]))
  for (const m of mine.models) if (!found.has(m.id) || (mine.times.at[m.id] ?? 0) > (theirs.times.at[m.id] ?? 0)) found.set(m.id, m)
  const [first, second] = mine.times.order > theirs.times.order ? [mine, theirs] : [theirs, mine]
  const ids = new Set([...first.models, ...second.models].map((m) => m.id))
  const models = [...ids].filter((id) => !(id in removed) || removed[id]! < (at[id] ?? 0)).map((id) => found.get(id)!)
  return { format: 1, models, times: { at, removed, order: Math.max(mine.times.order, theirs.times.order) } }
}

/** The saved copy is not a model list at all. */
export class BadModels extends Error {
  constructor() {
    super("The AI models in Google Drive can't be read. PixBoard left them as they are.")
  }
}

export interface ModelStore {
  read(): Promise<string | null>
  write(text: string): Promise<void>
}

/** True when this device got something new. */
export async function syncModels(ai: AiNative, drive: ModelStore, times: { read(): ModelTimes; write(next: ModelTimes): void }): Promise<boolean> {
  const text = await drive.read()
  let theirs: ModelFile = { format: 1, models: [], times: NO_TIMES }
  try {
    if (text) theirs = JSON.parse(text) as ModelFile
  } catch {
    throw new BadModels()
  }
  // A newer PixBoard wrote it. Leave it alone.
  if (theirs.format !== 1) return false
  const mine: ModelFile = { format: 1, models: await ai.export(), times: times.read() }
  const merged = mergeModels(mine, theirs)
  const changed = JSON.stringify(merged.models) !== JSON.stringify(mine.models)
  if (changed) await ai.replace(merged.models)
  times.write(merged.times)
  const out = JSON.stringify(merged)
  // Nothing to say yet: don't make an empty file.
  if (out !== text && (text || merged.models.length)) await drive.write(out)
  return changed
}
