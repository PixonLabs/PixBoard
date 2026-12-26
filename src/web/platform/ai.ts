import { Capacitor, registerPlugin } from '@capacitor/core'
import type { AiNative, KeyedModel, SavedModel } from '../../shared/ai'
import { NO_TIMES, type ModelTimes } from '../../shared/model-sync'
import type { DesktopBridge } from '../../shared/desktop'

/** The Java half is android/app/src/main/java/com/pixonlabs/pixboard/AiModels.java */
interface AiModels {
  list(): Promise<{ models: SavedModel[] }>
  save(options: { model: SavedModel; key?: string }): Promise<void>
  remove(options: { id: string }): Promise<void>
  order(options: { ids: string[] }): Promise<void>
  export(): Promise<{ models: KeyedModel[] }>
  replace(options: { models: KeyedModel[] }): Promise<void>
  post(options: { id: string; path: string; body: string }): Promise<{ status: number; text: string }>
}

function androidAi(): AiNative {
  const plugin = registerPlugin<AiModels>('AiModels')
  return {
    list: async () => (await plugin.list()).models,
    save: (model, key) => plugin.save({ model, key }),
    remove: (id) => plugin.remove({ id }),
    order: (ids) => plugin.order({ ids }),
    export: async () => (await plugin.export()).models,
    replace: (models) => plugin.replace({ models }),
    post: (id, path, body) => plugin.post({ id, path, body }),
  }
}

const bridge = (globalThis as { pixboardDesktop?: DesktopBridge }).pixboardDesktop

const TIMES = 'ai-model-times'
export const modelTimes = {
  read: (): ModelTimes => ({ ...NO_TIMES, ...(JSON.parse(localStorage.getItem(TIMES) ?? '{}') as Partial<ModelTimes>) }),
  write: (next: ModelTimes) => localStorage.setItem(TIMES, JSON.stringify(next)),
}

let tell = () => {}
/** Called after the person changes a model, so it can be synced. */
export const onModelsChanged = (listener: () => void) => void (tell = listener)

/** Notes when each change was made, which is what the sync goes by. */
function timed(native: AiNative): AiNative {
  const note = (change: (t: ModelTimes) => ModelTimes) => {
    modelTimes.write(change(modelTimes.read()))
    tell()
  }
  return {
    // Named one by one: the desktop's bridge can't be spread.
    list: () => native.list(),
    export: () => native.export(),
    replace: (models) => native.replace(models),
    post: (id, path, body) => native.post(id, path, body),
    async save(model, key) {
      await native.save(model, key)
      note((t) => ({ ...t, at: { ...t.at, [model.id]: Date.now() } }))
    },
    async remove(id) {
      await native.remove(id)
      note((t) => ({ ...t, removed: { ...t.removed, [id]: Date.now() } }))
    },
    async order(ids) {
      await native.order(ids)
      note((t) => ({ ...t, order: Date.now() }))
    },
  }
}

/** Puts an imported list in place in one write, so a failure changes nothing. `changed` are the ids it added or changed. */
export async function importModels(all: KeyedModel[], changed: string[]) {
  await native!.replace(all)
  const times = modelTimes.read()
  for (const id of changed) times.at[id] = Date.now()
  modelTimes.write(times)
  tell()
}

const native = Capacitor.getPlatform() === 'android' ? androidAi() : bridge?.ai

/** Undefined on the website, which has nowhere safe to keep a key. */
export const ai: AiNative | undefined = native && timed(native)
