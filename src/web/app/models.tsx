import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { DEFAULT_URL, SERVICES, toRequest, type Provider, type SavedModel } from '../../shared/ai'
import { ai } from '../platform/ai'

const SWAP = 'ai-swap'
export const swapOn = () => localStorage.getItem(SWAP) !== 'off'

export const useModels = () => useQuery({ queryKey: ['models'], queryFn: () => ai!.list(), enabled: Boolean(ai), networkMode: 'always' })

const field = 'h-11 w-full min-w-0 rounded bg-ground px-3'
const link = 'h-11 px-2 font-semibold underline'

function Form({ edit, onDone }: { edit?: SavedModel; onDone(): void }) {
  const client = useQueryClient()
  const [form, setForm] = useState({ name: edit?.name ?? '', provider: edit?.provider ?? ('google' as Provider), model: edit?.model ?? '', url: edit?.url ?? '' })
  const [key, setKey] = useState('')
  const [error, setError] = useState('')
  const [guide, setGuide] = useState(false)
  const set = (change: Partial<typeof form>) => setForm({ ...form, ...change })
  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={async (e) => {
        e.preventDefault()
        const url = (form.url.trim() || DEFAULT_URL[form.provider]).replace(/\/+$/, '')
        const model = form.model.trim()
        try {
          await ai!.save({ id: edit?.id ?? crypto.randomUUID(), name: form.name.trim() || model, provider: form.provider, model, url }, key.trim() || undefined)
          await client.invalidateQueries({ queryKey: ['models'] })
          onDone()
        } catch (failed) {
          setError((failed as Error).message.replace(/^Error invoking remote method '[^']*': (Error: )?/, ''))
        }
      }}
    >
      <button type="button" aria-expanded={guide} onClick={() => setGuide(!guide)} className={`${link} self-start ps-0`}>
        ? Where to get a key
      </button>
      {guide && (
        <ul className="flex flex-col gap-2">
          {SERVICES.map((s) => (
            <li key={s.name} className="flex flex-wrap items-center gap-x-2 rounded-2xl border border-line px-3 py-1">
              <span className="flex-1 font-medium">
                {s.name} <span className="font-normal text-soft">{s.free ? 'free tier' : 'paid'}</span>
              </span>
              <a href={s.keys} target="_blank" rel="noreferrer" className="flex h-11 items-center px-2 underline">
                Get a key
              </a>
              <button
                type="button"
                className={link}
                onClick={() => {
                  set({ name: s.name, provider: s.provider, model: s.model, url: s.url })
                  setGuide(false)
                }}
              >
                Use this
              </button>
            </li>
          ))}
        </ul>
      )}
      <label className="flex flex-col gap-1">
        <span className="text-sm text-soft">Format</span>
        <select value={form.provider} onChange={(e) => set({ provider: e.target.value as Provider, url: '' })} className={field}>
          <option value="google">Google</option>
          <option value="anthropic">Anthropic</option>
          <option value="openai">OpenAI and compatible services</option>
        </select>
      </label>
      <label className="flex flex-col gap-1">
        <span className="text-sm text-soft">Model id</span>
        <input required value={form.model} onChange={(e) => set({ model: e.target.value })} autoCapitalize="off" spellCheck={false} className={field} />
      </label>
      <label className="flex flex-col gap-1">
        <span className="text-sm text-soft">API key</span>
        <input type="password" required={!edit} value={key} onChange={(e) => setKey(e.target.value)} placeholder={edit ? 'Unchanged' : ''} autoComplete="off" className={field} />
      </label>
      <label className="flex flex-col gap-1">
        <span className="text-sm text-soft">Address (only for another service)</span>
        <input inputMode="url" value={form.url} onChange={(e) => set({ url: e.target.value })} placeholder={DEFAULT_URL[form.provider]} autoCapitalize="off" spellCheck={false} className={field} />
      </label>
      <label className="flex flex-col gap-1">
        <span className="text-sm text-soft">Name (optional)</span>
        <input value={form.name} onChange={(e) => set({ name: e.target.value })} maxLength={60} className={field} />
      </label>
      {error && <p role="alert">{error}</p>}
      <p className="text-sm text-soft">
        The key stays on this device, encrypted. When you chat, the service gets your messages and the board's name, columns and options. It never gets your items.
      </p>
      <div className="flex gap-3">
        <button type="submit" className="h-11 rounded-full bg-accent px-5 font-semibold text-on-accent">
          Save model
        </button>
        {edit && (
          <button type="button" onClick={onDone} className={link}>
            Cancel
          </button>
        )}
      </div>
    </form>
  )
}

/** The saved models: the first one is in use, and the order is the order of fallback. */
export function Models() {
  const client = useQueryClient()
  const models = useModels()
  const [editing, setEditing] = useState<string | null>(null)
  const [tested, setTested] = useState<Record<string, string>>({})
  const [swap, setSwap] = useState(swapOn)
  const list = models.data ?? []
  const refresh = () => client.invalidateQueries({ queryKey: ['models'] })
  const test = async (m: SavedModel) => {
    setTested((t) => ({ ...t, [m.id]: 'Testing…' }))
    const { path, body } = toRequest(m, 'Answer with one word.', [{ role: 'user', text: 'Say ok' }])
    const result = await ai!.post(m.id, path, body).then(
      (r) => (r.status < 300 ? 'It answers.' : `It refused (${r.status}).`),
      () => 'No answer.',
    )
    setTested((t) => ({ ...t, [m.id]: result }))
  }
  if (models.isPending) return <p className="text-soft">Loading…</p>
  return (
    <>
      <ul className="flex flex-col gap-3 empty:hidden">
        {list.map((m, i) => (
          <li key={m.id} className="rounded-2xl border border-line p-3">
            {editing === m.id ? (
              <Form edit={m} onDone={() => setEditing(null)} />
            ) : (
              <>
                <p className="flex flex-wrap items-baseline gap-2">
                  <span className="font-semibold">{m.name}</span>
                  <span className="text-sm text-soft wrap-anywhere">{m.model}</span>
                  {i === 0 && <span className="ms-auto text-sm font-semibold">In use</span>}
                </p>
                <div className="flex flex-wrap">
                  {i > 0 && (
                    <button type="button" className={link} onClick={() => void ai!.order([m.id]).then(refresh)}>
                      Use
                    </button>
                  )}
                  <button type="button" className={link} onClick={() => void test(m)}>
                    Test
                  </button>
                  <button type="button" className={link} onClick={() => setEditing(m.id)}>
                    Edit
                  </button>
                  <button type="button" className={link} onClick={() => void ai!.remove(m.id).then(refresh)}>
                    Delete
                  </button>
                  <span role="status" className="self-center px-2 text-soft">
                    {tested[m.id]}
                  </span>
                </div>
              </>
            )}
          </li>
        ))}
      </ul>
      {list.length > 1 && (
        <label className="flex h-11 items-center gap-3">
          <input
            type="checkbox"
            checked={swap}
            onChange={(e) => {
              localStorage.setItem(SWAP, e.target.checked ? 'on' : 'off')
              setSwap(e.target.checked)
            }}
            className="size-5 accent-mark"
          />
          Try the next model when one does not answer
        </label>
      )}
      {editing === 'new' || !list.length ? (
        <Form onDone={() => setEditing(null)} />
      ) : (
        <button type="button" onClick={() => setEditing('new')} className={`${link} self-start ps-0`}>
          Add another model
        </button>
      )}
    </>
  )
}
