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
import { Back, Close } from '../../ui/icons'
import { useIsPhone, useToast } from '../../ui/overlays'
import { ItemPanel } from '../board/item-panel'
import { exchange, forModel, rewind } from './chat'
import { ChatMessages, Steps, type ChatActions } from './chat-messages'
import { changesBetween, KeepSheet } from './keep-sheet'
import { turn } from './turn'
import { useDraft, type Said, type Saved, type Step } from './use-draft'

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
  const [quote, setQuote] = useState<string>()
  const [editing, setEditing] = useState<number>()
  // The chat as it will be, while an earlier message is asked again. The draft changes only when the answer is in.
  const [pending, setPending] = useState<Said[]>()
  const [seconds, setSeconds] = useState(0)
  const [steps, setSteps] = useState<Step[]>([])
  useEffect(() => {
    if (!working) return
    setSeconds(0)
    const timer = setInterval(() => setSeconds((n) => n + 1), 1000)
    return () => clearInterval(timer)
  }, [working])
  // Stop, or leaving, throws away the answer that is on its way.
  const asked = useRef(0)
  // Gives the person their words back when an edit did not go through.
  const giveBack = useRef(() => {})
  useEffect(() => () => void asked.current++, [])
  const current = data.items.find((i) => i.id === openItem)
  const input = useRef<HTMLInputElement>(null)

  /** `at` asks again from that message on, replacing it and what came after. */
  const send = async (said: string, { at, replyTo }: { at?: number; replyTo?: string } = {}) => {
    if (!said.trim() || working) return
    const mine = ++asked.current
    const base = at === undefined ? saved : rewind(saved, at, Boolean(board))
    const chat: Said[] = [...base.chat, { role: 'user', text: said.trim(), replyTo }]
    const typed = { text, editing, quote }
    giveBack.current = () => {
      setPending(undefined)
      if (at === undefined) return
      setText(typed.text)
      setEditing(typed.editing)
      setQuote(typed.quote)
    }
    if (at === undefined) update((s) => ({ ...s, chat }))
    else setPending(chat)
    setText('')
    setQuote(undefined)
    setEditing(undefined)
    setProblem('')
    setWorking(true)
    setSteps([])
    const started = Date.now()
    const elapsed = () => Math.round((Date.now() - started) / 1000)
    const done: Step[] = []
    const step = (line: string) => {
      if (mine !== asked.current) return
      done.push({ at: elapsed(), text: line })
      setSteps([...done])
    }
    const before = { app: base.app, columns: base.columns, samples: base.items.filter((i) => i.id.startsWith('sample-')) }
    const fail = (why: string) => {
      setProblem(why)
      giveBack.current()
    }
    try {
      const own = base.items.filter((i) => !i.id.startsWith('sample-'))
      const result = await turn(ai!, before, { name: base.name, groupId: data.groups[0]!.id, wantSamples: !board && !base.app }, forModel(chat), swapOn(), step)
      if (mine !== asked.current) return
      const { draft } = result
      update((s) => ({
        ...s,
        app: draft.app,
        columns: draft.columns,
        name: board ? s.name : (draft.app?.name ?? s.name),
        items: board ? own : [...draft.samples, ...own],
        chat: [...chat, { role: 'assistant', text: result.say, before, steps: done, took: elapsed() }],
      }))
      setPending(undefined)
      setSteps([])
      setUnseen(true)
    } catch (error) {
      if (mine !== asked.current) return
      console.error(error)
      fail(error instanceof AiError ? error.message : 'That didn’t work. Nothing changed.')
    } finally {
      if (mine === asked.current) setWorking(false)
    }
  }

  const stop = () => {
    asked.current++
    setWorking(false)
    giveBack.current()
  }

  const on: ChatActions = {
    reply: (at) => {
      setQuote(saved.chat[at]!.text)
      input.current?.focus()
    },
    copy: (at) =>
      void Promise.resolve()
        .then(() => navigator.clipboard.writeText(saved.chat[at]!.text))
        .then(
          () => toast({ text: 'Copied.' }),
          (error: Error) => toast({ text: `Could not copy (${error.message}).` }),
        ),
    edit: (at) => {
      setEditing(at)
      setText(saved.chat[at]!.text)
      setQuote(saved.chat[at]!.replyTo)
      input.current?.focus()
    },
    again: (at) => void send(saved.chat[at]!.text, { at, replyTo: saved.chat[at]!.replyTo }),
    // Only the words go: the app keeps what they changed.
    remove: (at) => {
      const [from, to] = exchange(saved.chat, at)
      const gone = saved.chat.slice(from, to)
      update((s) => ({ ...s, chat: [...s.chat.slice(0, from), ...s.chat.slice(to)] }))
      setEditing(undefined)
      setProblem('')
      toast({ text: 'Removed from the chat. The app stays as it is.', undo: () => update((s) => ({ ...s, chat: [...s.chat.slice(0, from), ...gone, ...s.chat.slice(from)] })) })
    },
    undo: (at) => {
      const [from] = exchange(saved.chat, at)
      setText(saved.chat[from]?.text ?? '')
      setEditing(undefined)
      update((s) => rewind(s, from, Boolean(board)))
    },
  }
  const shown = pending ?? saved.chat
  const unanswered = !working && !problem && shown.at(-1)?.role === 'user'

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

  // The newest message stays in view.
  const list = useRef<HTMLDivElement>(null)
  useEffect(() => {
    // Braces matter: newer Chrome's scrollTo returns a promise, which React would call as a cleanup.
    list.current?.scrollTo({ top: list.current.scrollHeight })
  }, [shown.length, working, problem, steps.length, tab])
  const noModel = models.data?.length === 0
  const chat = (
    <section aria-label="Chat" className="glass flex min-h-0 flex-1 flex-col p-3 md:w-[360px] md:flex-none">
      <div ref={list} className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto pb-3">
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
        <ChatMessages chat={shown} working={working} on={on} />
        <p role="status" className="text-soft empty:hidden">
          {working ? (steps.at(-1)?.text ?? 'Working…') : unanswered ? 'No answer came. Send it again, or edit it.' : problem}
        </p>
        {working && <p className="text-2xl font-semibold tabular-nums">{`${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`}</p>}
        {steps.length > 0 && <Steps steps={steps} title={`Steps (${steps.length})`} />}
      </div>
      {(editing !== undefined || quote) && (
        <div className="flex items-center gap-2 border-t border-line pt-1 text-sm text-soft">
          <p dir="auto" className="line-clamp-2 min-w-0 flex-1">
            {editing !== undefined ? 'Editing. Sending replaces this and what came after.' : `Replying to: ${quote}`}
          </p>
          <button
            type="button"
            aria-label="Cancel"
            onClick={() => {
              if (editing !== undefined) setText('')
              setEditing(undefined)
              setQuote(undefined)
            }}
            className="grid size-11 flex-none place-items-center md:size-9"
          >
            <Close size={16} />
          </button>
        </div>
      )}
      {!noModel && (
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault()
            void send(text, { at: editing, replyTo: quote })
          }}
        >
          <input ref={input} dir="auto" aria-label="Message" placeholder={existing || saved.chat.length ? 'Ask for a change' : 'Describe your app'} value={text} onChange={(e) => setText(e.target.value)} maxLength={2000} className="h-12 min-w-0 flex-1 rounded-full bg-ink/8 px-4" />
          {working ? (
            <button type="button" onClick={stop} className="h-12 flex-none rounded-full border border-line px-4 font-semibold">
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
