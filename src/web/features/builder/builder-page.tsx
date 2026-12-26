import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef, useState } from 'react'
import { useLocation } from 'wouter'
import { MiniAppView } from '../../../blocks/parts/mini-app'
import { AiError } from '../../../shared/ai-swap'
import { miniApp } from '../../../shared/mini-app'
import type { BoardData } from '../../../shared/types'
import { api, ApiError } from '../../api'
import { Models, swapOn, useModels } from '../../app/models'
import { ai } from '../../platform/ai'
import { Back } from '../../ui/icons'
import { useIsPhone, useToast } from '../../ui/overlays'
import { ItemPanel } from '../board/item-panel'
import { changesBetween, KeepSheet } from './keep-sheet'
import { turn } from './turn'
import { useDraft, type Saved } from './use-draft'

const EXAMPLES = ['A shopping list where I set priorities and prices', 'A study planner with subjects, hours and exam dates', 'A packing list grouped by bag']

/** Without a board id, the board does not exist yet. */
export function BuilderPage({ boardId, appId }: { boardId?: string; appId?: string }) {
  const board = useQuery({ queryKey: ['board', boardId], queryFn: () => api.board(boardId!), enabled: Boolean(boardId), refetchOnWindowFocus: false })
  if (!ai) return <p className="p-10">Making mini apps works in the installed PixBoard apps.</p>
  if (boardId && !board.data) return <p className="p-10 text-soft">{board.isError ? 'The board did not load.' : 'Opening the board…'}</p>
  return <Builder key={`${boardId}/${appId}`} board={board.data} appId={appId} />
}

function Builder({ board, appId }: { board?: BoardData; appId?: string }) {
  const isPhone = useIsPhone()
  const [, go] = useLocation()
  const client = useQueryClient()
  const toast = useToast()
  const models = useModels()
  const existing = board?.apps.find((a) => a.id === appId)
  const key = `draft:${board?.board.id ?? 'new'}:${appId ?? ''}`
  const start = (): Saved => ({
    name: board?.board.name ?? 'New app',
    app: miniApp.safeParse(existing?.definition).data ?? null,
    columns: board?.columns ?? [],
    items: [],
    chat: [],
    boardId: board?.board.id ?? crypto.randomUUID(),
    appId: appId ?? crypto.randomUUID(),
  })
  const { saved, data, actions, update, forget } = useDraft(key, start, board)
  const [text, setText] = useState(() => (history.state as { prompt?: string } | null)?.prompt ?? '')
  const [working, setWorking] = useState(false)
  const [problem, setProblem] = useState('')
  const [tab, setTab] = useState<'chat' | 'preview'>('chat')
  const [unseen, setUnseen] = useState(false)
  const [openItem, setOpenItem] = useState<string | null>(null)
  const [keeping, setKeeping] = useState(false)
  const [busy, setBusy] = useState(false)
  // Stop, or leaving, throws away the answer that is on its way.
  const asked = useRef(0)
  useEffect(() => () => void asked.current++, [])
  const current = data.items.find((i) => i.id === openItem)

  const send = async (said: string) => {
    if (!said.trim() || working) return
    const mine = ++asked.current
    const chat = [...saved.chat, { role: 'user' as const, text: said.trim() }]
    update((s) => ({ ...s, chat }))
    setText('')
    setProblem('')
    setWorking(true)
    const before = { app: saved.app, columns: saved.columns, samples: saved.items.filter((i) => i.id.startsWith('sample-')) }
    try {
      const own = saved.items.filter((i) => !i.id.startsWith('sample-'))
      const result = await turn(ai!, before, { name: saved.name, groupId: data.groups[0]!.id, wantSamples: !board && !saved.app }, chat.map(({ role, text }) => ({ role, text })), swapOn())
      if (mine !== asked.current) return
      if (!result) return setProblem('That didn’t work. Nothing changed.')
      const { draft } = result
      update((s) => ({
        ...s,
        app: draft.app,
        columns: draft.columns,
        name: board ? s.name : (draft.app?.name ?? s.name),
        items: board ? own : [...draft.samples, ...own],
        chat: [...chat, { role: 'assistant', text: result.say, before }],
      }))
      setUnseen(true)
    } catch (error) {
      if (mine !== asked.current) return
      console.error(error)
      setProblem(error instanceof AiError ? error.message : 'That didn’t work. Nothing changed.')
    } finally {
      if (mine === asked.current) setWorking(false)
    }
  }

  const undo = (at: number) => {
    const { before } = saved.chat[at]!
    if (!before) return
    update((s) => ({ ...s, app: before.app, columns: before.columns, items: board ? s.items : [...before.samples, ...s.items.filter((i) => !i.id.startsWith('sample-'))], chat: s.chat.slice(0, at - 1) }))
    setText(saved.chat[at - 1]?.text ?? '')
  }
  const last = saved.chat.map((m) => Boolean(m.before)).lastIndexOf(true)

  const keep = async (agreed: Set<string>) => {
    const changes = changesBetween(board?.columns ?? [], saved.columns)
    // A rename without a tick keeps the old name.
    const columns = saved.columns.map((c) => {
      const old = changes.renamed.find((r) => r.column.id === c.id)
      return old && !agreed.has(c.id) ? { ...c, name: old.from } : c
    })
    const own = saved.items.filter((i) => !i.id.startsWith('sample-'))
    setBusy(true)
    try {
      await api.keepApp({
        boardId: saved.boardId,
        newBoard: board ? undefined : saved.name,
        app: { id: saved.appId, name: saved.app!.name, definition: saved.app },
        columns: columns.map(({ id, type, name, settings, position }) => ({ id, type, name, settings, position })),
        removed: changes.removed.filter((c) => agreed.has(c.id)).map((c) => c.id),
        items: board ? [] : own.map(({ id, name, position, values }) => ({ id, name, position, values })),
      })
      forget()
      await client.invalidateQueries({ queryKey: ['boards'] })
      client.removeQueries({ queryKey: ['board', saved.boardId] })
      go(`/b/${saved.boardId}`, { replace: true })
    } catch (error) {
      console.error(error)
      toast({ text: error instanceof ApiError ? `Not kept: ${error.message}` : 'Not kept. Try again.' })
      setBusy(false)
    }
  }

  const noModel = models.data?.length === 0
  const chat = (
    <section aria-label="Chat" className="glass flex min-h-0 flex-1 flex-col p-3 md:w-[360px] md:flex-none">
      <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto pb-3">
        {noModel ? (
          <>
            <p className="font-semibold">First, add your AI model.</p>
            <Models />
          </>
        ) : (
          !saved.chat.length && (
            <>
              <p className="text-soft">{existing ? 'What should change?' : 'Say what you need. You can change it as we go.'}</p>
              {!existing && EXAMPLES.map((e) => (
                <button key={e} type="button" onClick={() => void send(e)} className="rounded-2xl border border-line px-4 py-3">
                  {e}
                </button>
              ))}
            </>
          )
        )}
        {saved.chat.map((m, i) =>
          m.role === 'user' ? (
            <p key={i} dir="auto" className="max-w-[85%] self-end rounded-[20px] rounded-ee-md bg-ink px-4 py-2.5 text-card wrap-anywhere">
              {m.text}
            </p>
          ) : (
            <div key={i} className="flex flex-col items-start gap-1">
              <p dir="auto" className="wrap-anywhere">
                {m.text}
              </p>
              {i === last && (
                <button type="button" onClick={() => undo(i)} className="h-11 font-semibold underline">
                  Undo
                </button>
              )}
            </div>
          ),
        )}
        <p role="status" className="text-soft empty:hidden">
          {working ? 'Working…' : problem}
        </p>
      </div>
      {!noModel && (
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault()
            void send(text)
          }}
        >
          <input dir="auto" aria-label="Message" placeholder={existing || saved.chat.length ? 'Ask for a change' : 'Describe your app'} value={text} onChange={(e) => setText(e.target.value)} maxLength={2000} className="h-12 min-w-0 flex-1 rounded-full bg-ink/8 px-4" />
          {working ? (
            <button
              type="button"
              onClick={() => {
                asked.current++
                setWorking(false)
              }}
              className="h-12 flex-none rounded-full border border-line px-4 font-semibold"
            >
              Stop
            </button>
          ) : (
            <button type="submit" className="h-12 flex-none rounded-full bg-accent px-4 font-semibold text-on-accent">
              Send
            </button>
          )}
        </form>
      )}
    </section>
  )
  const preview = (
    <section aria-label="Preview" className="flex min-h-0 min-w-0 flex-1 flex-col gap-3 overflow-y-auto">
      {saved.app ? (
        <>
          <p className="text-sm text-soft">Preview. Try anything: nothing is saved to a board until you press Keep.</p>
          <MiniAppView app={saved.app} data={data} actions={actions} onOpen={setOpenItem} />
        </>
      ) : (
        <p className="text-soft">Your app shows here.</p>
      )}
    </section>
  )
  return (
    <main className="flex h-[var(--screen)] flex-col gap-3 px-3 pt-[max(0.625rem,env(safe-area-inset-top))] pb-[max(0.625rem,env(safe-area-inset-bottom))]">
      <header className="flex items-center gap-2">
        <button type="button" onClick={() => go(board ? `/b/${board.board.id}` : '/')} aria-label="Back" className="grid size-11 flex-none place-items-center">
          <Back size={22} />
        </button>
        <h1 dir="auto" className="min-w-0 flex-1 truncate text-[23px] font-bold">
          {saved.app?.name ?? 'New app'}
        </h1>
        {saved.chat.length > 0 && (
          <button
            type="button"
            className="h-11 px-2 text-soft underline"
            onClick={() => {
              forget()
              go(board ? `/b/${board.board.id}` : '/', { replace: true })
            }}
          >
            Discard
          </button>
        )}
        <button type="button" disabled={!saved.app || working} onClick={() => setKeeping(true)} className="h-11 flex-none rounded-full bg-accent px-5 font-semibold text-on-accent disabled:opacity-40">
          Keep
        </button>
      </header>
      {isPhone && (
        <div role="group" aria-label="Builder" className="glass flex flex-none gap-1 p-1">
          {(['chat', 'preview'] as const).map((t) => (
            <button
              key={t}
              type="button"
              aria-pressed={tab === t}
              onClick={() => {
                setTab(t)
                if (t === 'preview') setUnseen(false)
              }}
              className="h-11 flex-1 rounded-full text-center font-medium capitalize aria-pressed:bg-ink aria-pressed:text-card"
            >
              {t}
              {t === 'preview' && unseen && tab !== t && <span aria-label="changed" className="ms-1.5 inline-block size-2 rounded-full bg-accent" />}
            </button>
          ))}
        </div>
      )}
      {isPhone ? (
        tab === 'chat' ? chat : preview
      ) : (
        <div className="flex min-h-0 flex-1 gap-4">
          {chat}
          {preview}
        </div>
      )}
      {current && <ItemPanel key={current.id} data={data} item={current} actions={actions} onClose={() => setOpenItem(null)} />}
      {keeping && <KeepSheet changes={changesBetween(board?.columns ?? [], saved.columns)} busy={busy} newBoard={!board} onKeep={(agreed) => void keep(agreed)} onClose={() => setKeeping(false)} />}
    </main>
  )
}
