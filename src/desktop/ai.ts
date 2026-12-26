// The person's AI models on Linux and Windows. Keys are encrypted by the system. The screens get them only to sync them to Drive.
import { safeUrl, type AiNative, type KeyedModel } from '../shared/ai'

export interface Settings {
  fetch: typeof fetch
  /** Where the list is kept. `write` encrypts where the system can; elsewhere it lasts until the app closes. */
  store: { read(): Promise<string | null>; write(text: string): Promise<void> }
}

export function desktopAi({ fetch, store }: Settings): AiNative {
  const load = async (): Promise<KeyedModel[]> => JSON.parse((await store.read()) ?? '[]')
  const save = (list: KeyedModel[]) => store.write(JSON.stringify(list))
  return {
    list: async () => (await load()).map(({ key: _, ...model }) => model),
    async save({ id, name, provider, model, url, vision, enabled, service }, key) {
      if (!safeUrl(url)) throw new Error('The address must start with https://')
      const list = await load()
      const at = list.findIndex((m) => m.id === id)
      const before = list[at]
      // A key only ever goes to the address it was entered for.
      const kept = key || (before && before.url === url && before.provider === provider ? before.key : '')
      if (!kept) throw new Error('Enter the key')
      const next = { id, name, provider, model, url, vision, enabled, service, key: kept }
      await save(at < 0 ? [...list, next] : list.map((m) => (m.id === id ? next : m)))
    },
    remove: async (id) => save((await load()).filter((m) => m.id !== id)),
    order: async (ids) => {
      const list = await load()
      await save([...ids.flatMap((id) => list.find((m) => m.id === id) ?? []), ...list.filter((m) => !ids.includes(m.id))])
    },
    export: load,
    // What Drive brought is checked like what a person types.
    replace: (list) => save(list.filter((m) => safeUrl(m.url) && m.key)),
    async post(id, path, body) {
      const m = (await load()).find((x) => x.id === id)
      if (!m || !/^\/(?!\/)/.test(path) || path.includes('..')) throw new Error('No such model')
      const auth: Record<string, string> =
        m.provider === 'anthropic'
          ? { 'x-api-key': m.key, 'anthropic-version': '2026-10-21' }
          : m.provider === 'google'
            ? { 'x-goog-api-key': m.key }
            : { authorization: `Bearer ${m.key}` }
      const res = await fetch(m.url + path, { method: 'POST', headers: { 'content-type': 'application/json', ...auth }, body, redirect: 'error', signal: AbortSignal.timeout(300_000) })
      return { status: res.status, text: await res.text() }
    },
  }
}
