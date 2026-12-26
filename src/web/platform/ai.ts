import { Capacitor, registerPlugin } from '@capacitor/core'
import type { AiNative, SavedModel } from '../../shared/ai'
import type { DesktopBridge } from '../../shared/desktop'

/** The Java half is android/app/src/main/java/com/pixonlabs/pixboard/AiModels.java */
interface AiModels {
  list(): Promise<{ models: SavedModel[] }>
  save(options: { model: SavedModel; key?: string }): Promise<void>
  remove(options: { id: string }): Promise<void>
  order(options: { ids: string[] }): Promise<void>
  post(options: { id: string; path: string; body: string }): Promise<{ status: number; text: string }>
}

function androidAi(): AiNative {
  const plugin = registerPlugin<AiModels>('AiModels')
  return {
    list: async () => (await plugin.list()).models,
    save: (model, key) => plugin.save({ model, key }),
    remove: (id) => plugin.remove({ id }),
    order: (ids) => plugin.order({ ids }),
    post: (id, path, body) => plugin.post({ id, path, body }),
  }
}

const bridge = (globalThis as { pixboardDesktop?: DesktopBridge }).pixboardDesktop

/** Undefined on the website, which has nowhere safe to keep a key. */
export const ai: AiNative | undefined = Capacitor.getPlatform() === 'android' ? androidAi() : bridge?.ai
