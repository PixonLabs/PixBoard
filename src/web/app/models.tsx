import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { DEFAULT_URL, isVision, SERVICES, type Provider, type SavedModel, type Service } from '../../shared/ai'
import { restingFor, testModel } from '../../shared/ai-swap'
import { ai } from '../platform/ai'
import { ArrowDown, ArrowUp, Back } from '../ui/icons'
import { Panel } from '../ui/overlays'
import { ModelFiles } from './model-file'
import { useStorage } from './sync'

const SWAP = 'ai-swap'
export const swapOn = () => localStorage.getItem(SWAP) !== 'off'

export const useModels = () => useQuery({ queryKey: ['models'], queryFn: () => ai!.list(), enabled: Boolean(ai), networkMode: 'always' })

const field = 'h-11 w-full min-w-0 rounded bg-ground px-3'
const link = 'h-11 px-2 font-semibold underline'
const arrow = 'grid size-11 place-items-center rounded-full disabled:opacity-25'

/** `edit` changes a saved model. `from` fills a new one in from a service. */
function Form({ edit, from, onDone, onExample }: { edit?: SavedModel; from?: Service; onDone(): void; onExample(): void }) {
  const client = useQueryClient()
  const start = edit ?? from
  const [form, setForm] = useState({ name: start?.name ?? '', provider: start?.provider ?? ('openai' as Provider), model: start?.model ?? '', url: start?.url ?? '' })
  const [key, setKey] = useState('')
  const [error, setError] = useState('')
  const set = (change: Partial<typeof form>) => setForm({ ...form, ...change })
  const onDrive = useStorage().place === 'drive'
  // The saved key stays on the native side, and only for the same address. Dots stand for it.
  const saved = edit && edit.provider === form.provider && edit.url === (form.url.trim() || DEFAULT_URL[form.provider]).replace(/\/+$/, '')
  return (
    <form
      aria-label={edit ? 'Edit model' : 'Add a model'}
      className="flex flex-col gap-3 rounded-2xl border border-line p-3"
      onSubmit={async (e) => {
        e.preventDefault()
        const url = (form.url.trim() || DEFAULT_URL[form.provider]).replace(/\/+$/, '')
        const model = form.model.trim()
        try {
          // What the form doesn't show stays, while it still fits.
          const kept = { enabled: edit?.enabled, service: edit?.url === url ? edit.service : undefined, vision: edit?.url === url && edit.model === model ? edit.vision : undefined }
          await ai!.save({ ...kept, id: edit?.id ?? crypto.randomUUID(), name: form.name.trim() || model, provider: form.provider, model, url }, key.trim() || undefined)
          await client.invalidateQueries({ queryKey: ['models'] })
          onDone()
        } catch (failed) {
          setError((failed as Error).message.replace(/^Error invoking remote method '[^']*': (Error: )?/, ''))
        }
      }}
    >
      <h3 className="font-semibold">{edit ? 'Edit model' : 'Add a model'}</h3>
      <label className="flex flex-col gap-1">
        <span className="text-sm text-soft">Name (e.g. Fast, Smart)</span>
        <input value={form.name} onChange={(e) => set({ name: e.target.value })} maxLength={40} className={field} />
      </label>
      <label className="flex flex-col gap-1">
        <span className="text-sm text-soft">Model (e.g. openai/gpt-oss-120b)</span>
        <input required value={form.model} onChange={(e) => set({ model: e.target.value })} autoCapitalize="off" spellCheck={false} className={field} />
      </label>
      <label className="flex flex-col gap-1">
        <span className="text-sm text-soft">{saved ? 'API key (saved. Type to replace it)' : 'API key'}</span>
        <input type="password" required={!saved} value={key} onChange={(e) => setKey(e.target.value)} placeholder={saved ? '••••••••••••••••' : ''} autoComplete="off" className={`${field} placeholder:text-ink`} />
      </label>
      <label className="flex flex-col gap-1">
        <span className="text-sm text-soft">Format</span>
        <select value={form.provider} onChange={(e) => set({ provider: e.target.value as Provider, url: '' })} className={field}>
          <option value="openai">OpenAI and compatible services</option>
          <option value="google">Google</option>
          <option value="anthropic">Anthropic</option>
        </select>
      </label>
      <label className="flex flex-col gap-1">
        <span className="text-sm text-soft">Base URL (blank for OpenAI, Anthropic, Gemini)</span>
        <input inputMode="url" value={form.url} onChange={(e) => set({ url: e.target.value })} placeholder={DEFAULT_URL[form.provider]} autoCapitalize="off" spellCheck={false} className={field} />
      </label>
      {error && <p role="alert">{error}</p>}
      <p className="text-sm text-soft">
        {onDrive ? 'Your models and keys are also saved in PixBoard\'s hidden folder in your Google Drive, for your other devices.' : 'The key stays on this device, encrypted.'} When you chat, the service gets your messages, with any items you list in them, and the board's name, columns and options. It also gets your newest ratings: what you asked for in other apps and how you rated the answer. It never gets the items on your board.
      </p>
      <div className="flex flex-wrap gap-3">
        <button type="submit" className="h-11 rounded-full bg-accent px-5 font-semibold text-on-accent">
          {edit ? 'Save changes' : 'Add model'}
        </button>
        <button type="button" onClick={edit ? onDone : onExample} className={link}>
          {edit ? 'Cancel' : 'Use Groq example'}
        </button>
      </div>
    </form>
  )
}

/** The "?" guide: services, example model names and where to get each key. */
function Guide({ onUse, onClose }: { onUse(service: Service): void; onClose(): void }) {
  return (
    <Panel label="Where to get a model" onClose={onClose} head={<h2 className="text-xl font-semibold">Where to get a model</h2>}>
      <p className="text-soft">
        Create an account, make an API key, then paste it in PixBoard with the model name below. Names and free limits change, so check the service's model list if one stops working. Save several and turn on automatic swap to roll over when one hits its limit.
      </p>
      <ul className="flex flex-col gap-3">
        {SERVICES.map((s) => (
          <li key={s.name} className="rounded-2xl border border-line px-3 py-2 wrap-anywhere">
            <h3 className="font-semibold">{s.name}</h3>
            <p>{s.free}</p>
            <p className="text-sm text-soft">Model: {s.model}</p>
            <p className="text-sm text-soft">Base URL: {s.url === DEFAULT_URL[s.provider] ? 'leave blank' : s.url}</p>
            {s.note && <p className="text-sm">{s.note}</p>}
            <div className="flex flex-wrap">
              <a href={s.keys} target="_blank" rel="noreferrer" className="flex h-11 items-center px-2 font-semibold underline">
                Get a key
              </a>
              <button type="button" className={link} onClick={() => onUse(s)}>
                Use this
              </button>
            </div>
          </li>
        ))}
      </ul>
    </Panel>
  )
}

/** The saved models: one is in use, and the others are the fallback, in the order shown. */
export function Models() {
  const client = useQueryClient()
  const models = useModels()
  // `n` gives the form a fresh start each time it is filled again.
  const [draft, setDraft] = useState<{ n: number; edit?: SavedModel; from?: Service }>({ n: 0 })
  const [guide, setGuide] = useState(false)
  const [status, setStatus] = useState('')
  // Shown in the model's own card: a line above the list can be off a phone's screen.
  const [tested, setTested] = useState<{ id: string; text: string }>()
  const [swap, setSwap] = useState(swapOn)
  // Keeps the "failed recently" minutes fresh while the screen is open.
  const [, tick] = useState(0)
  useEffect(() => {
    const timer = setInterval(() => tick((n) => n + 1), 15_000)
    return () => clearInterval(timer)
  }, [])
  const list = models.data ?? []
  const refresh = () => client.invalidateQueries({ queryKey: ['models'] })
  const fill = (next: { edit?: SavedModel; from?: Service }) => setDraft((d) => ({ n: d.n + 1, ...next }))
  const change = (done: Promise<void>, note: string) =>
    void done.then(refresh).then(
      () => setStatus(note),
      () => setStatus('That did not work.'),
    )
  const move = (i: number, by: -1 | 1) => {
    const ids = list.map((m) => m.id)
    ;[ids[i], ids[i + by]] = [ids[i + by]!, ids[i]!]
    change(ai!.order(ids), 'Order changed.')
  }
  const inUse = list.find((m) => m.enabled !== false)?.id
  const test = async (m: SavedModel) => {
    setTested({ id: m.id, text: 'Testing… up to a minute.' })
    const text = await testModel(ai!, m)
    setTested({ id: m.id, text })
  }
  if (models.isPending) return <p className="text-soft">Loading…</p>
  return (
    <>
      <div className="flex items-start gap-3">
        <p className="flex-1 text-soft">
          Save the AI models you use. Tap Use to switch. With automatic swap on, if the model in use is rate limited, down or rejects the key, PixBoard tries the next one and skips the failed one for 5 minutes. The order below is the fallback order.
        </p>
        <button type="button" aria-label="Where to get a model" onClick={() => setGuide(true)} className="grid size-11 flex-none place-items-center rounded-full border border-line text-xl font-bold">
          ?
        </button>
      </div>
      <label className="flex items-center gap-3 rounded-2xl border border-line p-3">
        <input
          type="checkbox"
          role="switch"
          checked={swap}
          onChange={(e) => {
            localStorage.setItem(SWAP, e.target.checked ? 'on' : 'off')
            setSwap(e.target.checked)
          }}
          className="size-5 flex-none accent-mark"
        />
        <span>
          <span className="block font-semibold">Automatic swap</span>
          <span className="text-sm text-soft">{swap ? 'On: fall back to the next model when one fails' : 'Off: only the model in use is asked'}</span>
        </span>
      </label>
      <p role="status" className="text-soft empty:hidden">
        {status || (list.length ? '' : 'No saved models yet.')}
      </p>
      <ul className="flex flex-col gap-3 empty:hidden">
        {list.map((m, i) => (
          <li key={m.id} className="flex items-start rounded-2xl border border-line wrap-anywhere">
            <details className="group min-w-0 flex-1">
              <summary className="flex cursor-pointer list-none items-center gap-3 p-3 [&::-webkit-details-marker]:hidden">
                <span className="min-w-0 flex-1">
                  <span className="block font-semibold">{m.name + (m.id === inUse ? '  ·  in use' : m.enabled === false ? '  ·  off' : '')}</span>
                  <span className="block">
                    {m.model}
                    {isVision(m) && <span className="ms-2 inline-block rounded-full border border-line px-2 text-sm font-semibold">Vision</span>}
                  </span>
                </span>
                <span aria-hidden className="-rotate-90 text-soft group-open:rotate-90">
                  <Back />
                </span>
              </summary>
              <div className="px-3 pb-2">
                {m.url !== DEFAULT_URL[m.provider] && <p className="text-sm text-soft">{m.url}</p>}
                {restingFor(m.id) > 0 && <p className="text-sm text-soft">Failed recently, skipped for {restingFor(m.id)} min</p>}
                <div className="flex flex-wrap gap-x-2">
                  {m.enabled !== false && m.id !== inUse && (
                    <button type="button" className={link} onClick={() => change(ai!.order([m.id]), `Now using ${m.name}.`)}>
                      Use
                    </button>
                  )}
                  <button type="button" className={link} onClick={() => void test(m)}>
                    Test
                  </button>
                  <button type="button" className={link} onClick={() => fill({ edit: m })}>
                    Edit
                  </button>
                  <button type="button" className={link} onClick={() => change(ai!.save({ ...m, enabled: m.enabled === false }), m.enabled === false ? `${m.name} is on.` : `${m.name} is off.`)}>
                    {m.enabled === false ? 'Turn on' : 'Turn off'}
                  </button>
                  <button type="button" className={link} onClick={() => change(ai!.remove(m.id), 'Deleted.')}>
                    Delete
                  </button>
                </div>
                {tested?.id === m.id && (
                  <p role="status" className="text-soft">
                    {tested.text}
                  </p>
                )}
              </div>
            </details>
            {list.length > 1 && (
              <div className="flex flex-none flex-col p-1">
                <button type="button" aria-label={`Move ${m.name} up`} disabled={i === 0} onClick={() => move(i, -1)} className={arrow}>
                  <ArrowUp />
                </button>
                <button type="button" aria-label={`Move ${m.name} down`} disabled={i === list.length - 1} onClick={() => move(i, 1)} className={arrow}>
                  <ArrowDown />
                </button>
              </div>
            )}
          </li>
        ))}
      </ul>
      <ModelFiles onDone={(note) => void refresh().then(() => setStatus(note))} />
      <Form key={draft.n} edit={draft.edit} from={draft.from} onDone={() => fill({})} onExample={() => fill({ from: SERVICES[0] })} />
      {guide && (
        <Guide
          onClose={() => setGuide(false)}
          onUse={(service) => {
            fill({ from: service })
            setStatus(`Filled in ${service.name}. Paste your API key below and press Add model.`)
            setGuide(false)
          }}
        />
      )}
    </>
  )
}
