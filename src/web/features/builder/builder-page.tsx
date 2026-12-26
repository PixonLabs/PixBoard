import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef, useState } from 'react'
import { useLocation } from 'wouter'
import { customScreens } from '../../../blocks/parts/html'
import { MiniAppView } from '../../../blocks/parts/mini-app'
import { miniApp } from '../../../shared/mini-app'
import type { BoardData } from '../../../shared/types'
import { api, ApiError } from '../../api'
import { Models, swapOn, useModels } from '../../app/models'
import { forgetRating, lessonOf, ratings, remember } from '../../app/ratings'
import { ai } from '../../platform/ai'
import { exportText } from '../../platform/export-file'
import { Back, Close, Share } from '../../ui/icons'
import { useIsPhone, useToast } from '../../ui/overlays'
import { ItemPanel } from '../board/item-panel'
import { exchange, forModel, mistake, ratedBy, reviewOf, rewind, transcript, userMessage } from './chat'
import { ChatMessages, Steps, type ChatActions } from './chat-messages'
import { changesBetween, KeepSheet } from './keep-sheet'
import { endRun, runOf, startRun, useRun, type Typed } from './runs'
import { turn } from './turn'
import { useDraft, type Said, type Saved } from './use-draft'

const REMEMBERED = 'Remembered for your next apps. You can see it in Settings.'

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
  const run = useRun(key)
  const working = run?.working ?? false
  const problem = run?.problem ?? ''
  const steps = run?.steps ?? []
  const [tab, setTab] = useState<'chat' | 'preview'>('chat')
  const [unseen, setUnseen] = useState(false)
  const [openItem, setOpenItem] = useState<string | null>(null)
  const [keeping, setKeeping] = useState(false)
  const [busy, setBusy] = useState(false)
  const [quote, setQuote] = useState<string>()
  const [editing, setEditing] = useState<number>()
  /** The answer that is being reviewed as not right. */
  const [reviewing, setReviewing] = useState<number>()
  const [, tick] = useState(0)
  useEffect(() => {
    if (!working) return
    const timer = setInterval(() => tick((n) => n + 1), 1000)
    return () => clearInterval(timer)
  }, [working])
  const seconds = run ? Math.round((Date.now() - run.started) / 1000) : 0
  const giveBack = (typed?: Typed) => {
    if (typed?.editing === undefined) return
    setText(typed.text)
    setEditing(typed.editing)
    setQuote(typed.quote)
  }
  // Takes in what happened to a request, also one that ended while this screen was closed.
  useEffect(() => {
    if (!run || run.working) return
    if (run.problem) return giveBack(run.typed)
    // The answer is saved already: read it.
    update((s) => JSON.parse(localStorage.getItem(key) ?? 'null') ?? s)
    setUnseen(true)
    endRun(key)
  }, [run])
  const current = data.items.find((i) => i.id === openItem)
  const input = useRef<HTMLInputElement>(null)

  /** `at` asks again from that message on, replacing it and what came after. */
  const send = (said: string, { at, replyTo, review }: { at?: number; replyTo?: string; review?: Said['review'] } = {}) => {
    // Asking a review again, edited or not, keeps it a review.
    const reviewed = review ?? (at === undefined ? undefined : saved.chat[at]!.review)
    if ((!said.trim() && !reviewed) || runOf(key)?.working) return
    const base = at === undefined ? saved : rewind(saved, at, Boolean(board))
    const chat: Said[] = [...base.chat, userMessage(said, replyTo, reviewed)]
    const typed = { text, editing, quote }
    // Sent with Check, or edited: what was wanted goes with the mistake.
    if (reviewed?.lesson && (review || at === editing) && remember(mistake(reviewed.lesson, chat.at(-1)!.review!))) toast({ text: REMEMBERED })
    // This chat tells the model about its own ratings.
    const here = new Set(chat.flatMap((m) => [m.lesson, m.review?.lesson]))
    const lessons = ratings().filter((r) => !here.has(r.id)).map(lessonOf)
    // Saved also for a rewind, so the answer has a draft to go to.
    update((s) => (at === undefined ? { ...s, chat } : s))
    setText('')
    setQuote(undefined)
    setEditing(undefined)
    setReviewing(undefined)
    const before = { app: base.app, columns: base.columns, samples: base.items.filter((i) => i.id.startsWith('sample-')) }
    const about = { name: base.name, groupId: data.groups[0]!.id, wantSamples: !board && !base.app, custom: customScreens(), onBoard: Boolean(board), lessons }
    void startRun(key, { pending: at === undefined ? undefined : chat, typed }, async (step, took, done) => {
      const { draft, say, changed } = await turn(ai!, before, about, forModel(chat), swapOn(), step)
      return (s) => {
        const own = (board ? base.items : s.items).filter((i) => !i.id.startsWith('sample-'))
        return {
          ...s,
          app: draft.app,
          columns: draft.columns,
          name: board ? s.name : (draft.app?.name ?? s.name),
          items: board ? own : [...draft.samples, ...own],
          chat: [...chat, { role: 'assistant', text: say, changed, before, steps: done, took: took() }],
        }
      }
    })
  }

  const stop = () => {
    const typed = runOf(key)?.typed
    endRun(key)
    giveBack(typed)
  }

  const rate = (at: number, rating?: Said['rating']) => {
    const { id, rated } = ratedBy(saved.chat, at, rating)
    const was = saved.chat[at]!.rating
    // Taking a "Not right" off leaves alone a later answer that fixed it, remembered under the same id.
    const fixed = !rating && was === 'bad' && ratings().some((r) => r.id === id && r.rating === 'good')
    if (!fixed) {
      if (!rated) forgetRating(id)
      else if (remember(rated) && rating === 'good') toast({ text: REMEMBERED })
    }
    update((s) => ({ ...s, chat: s.chat.map((m, i) => (i === at ? { ...m, rating, lesson: id } : m)) }))
  }
  const endReview = () => {
    if (reviewing === undefined) return
    rate(reviewing)
    setReviewing(undefined)
    setText('')
  }

  const on: ChatActions = {
    good: (at) => {
      if (reviewing === at) endReview()
      rate(at, saved.chat[at]!.rating === 'good' ? undefined : 'good')
    },
    bad: (at) => {
      if (reviewing === at) return endReview()
      // Opening a review again keeps what was remembered for it.
      if (saved.chat[at]!.rating !== 'bad' || !saved.chat[at]!.lesson) rate(at, 'bad')
      if (editing !== undefined) setText('')
      setEditing(undefined)
      setQuote(undefined)
      setReviewing(at)
      input.current?.focus()
    },
    reply: (at) => {
      if (editing !== undefined) setText('')
      setEditing(undefined)
      setReviewing(undefined)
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
      const { review, text } = saved.chat[at]!
      setReviewing(undefined)
      setEditing(at)
      setText(review ? (review.wanted ?? '') : text)
      setQuote(saved.chat[at]!.replyTo)
      input.current?.focus()
    },
    again: (at) => send(saved.chat[at]!.text, { at, replyTo: saved.chat[at]!.replyTo }),
    // Only the words go: the app keeps what they changed.
    remove: (at) => {
      const [from, to] = exchange(saved.chat, at)
      const gone = saved.chat.slice(from, to)
      update((s) => ({ ...s, chat: [...s.chat.slice(0, from), ...s.chat.slice(to)] }))
      setEditing(undefined)
      setReviewing(undefined)
      endRun(key)
      toast({ text: 'Removed from the chat. The app stays as it is.', undo: () => update((s) => ({ ...s, chat: [...s.chat.slice(0, from), ...gone, ...s.chat.slice(from)] })) })
    },
    undo: (at) => {
      const [from] = exchange(saved.chat, at)
      const mine = saved.chat[from]
      // An undone review is a review again, not a message of its own words.
      const reviewed = mine?.review ? saved.chat.slice(0, from).findLastIndex((m) => m.role === 'assistant' && m.text === mine.review!.answered) : -1
      setText((mine?.review ? mine.review.wanted : mine?.text) ?? '')
      setReviewing(reviewed < 0 ? undefined : reviewed)
      if (reviewed >= 0) setQuote(undefined)
      setEditing(undefined)
      endRun(key)
      update((s) => rewind(s, from, Boolean(board)))
    },
  }
  const shown = run?.pending ?? saved.chat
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
    // Reviewing the last answer opens a line that would cover its buttons.
  }, [shown.length, working, problem, steps.length, tab, reviewing === shown.length - 1])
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
                <button key={e} type="button" onClick={() => send(e)} className="rounded-2xl border border-line px-4 py-3">
                  {e}
                </button>
              ))}
            </>
          )
        )}
        <ChatMessages chat={shown} working={working} on={on} />
        <p role="status" className="text-sm text-soft empty:hidden">
          {working ? (steps.at(-1)?.text ?? 'Working…') : unanswered ? 'No answer came. Send it again, or edit it.' : problem}
        </p>
        {steps.length > 0 && <Steps steps={steps} title={working ? `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}, steps (${steps.length})` : `Steps (${steps.length})`} />}
      </div>
      {(editing !== undefined || reviewing !== undefined || quote) && (
        <div className="flex items-center gap-2 border-t border-line pt-1 text-sm text-soft">
          <p dir="auto" className="line-clamp-2 min-w-0 flex-1">
            {editing !== undefined ? 'Editing. Sending replaces this and what came after.' : reviewing !== undefined ? 'Say what you wanted, or just press Check.' : `Replying to: ${quote}`}
          </p>
          <button
            type="button"
            aria-label="Cancel"
            onClick={() => {
              endReview()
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
            send(text, { at: editing, replyTo: quote, review: reviewing === undefined ? undefined : reviewOf(saved.chat, reviewing) })
          }}
        >
          <input ref={input} dir="auto" aria-label="Message" placeholder={reviewing !== undefined ? 'What did you want?' : existing || saved.chat.length ? 'Ask for a change' : 'Describe your app'} value={text} onChange={(e) => setText(e.target.value)} maxLength={2000} className="h-12 min-w-0 flex-1 rounded-full bg-ink/8 px-4" />
          {working ? (
            <button type="button" onClick={stop} className="h-12 flex-none rounded-full border border-line px-4 font-semibold">
              Stop
            </button>
          ) : (
            <button type="submit" className="h-12 flex-none rounded-full bg-accent px-4 font-semibold text-on-accent">
              {reviewing === undefined ? 'Send' : 'Check'}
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
            aria-label="Export chat"
            title="Export chat"
            className="grid size-11 flex-none place-items-center text-soft"
            onClick={() => {
              const name = (saved.app?.name ?? saved.name).replace(/[^\p{L}\p{N} _-]/gu, '').trim() || 'app'
              void exportText(`${name} chat.md`, transcript(saved, { problem, steps })).catch((error: Error) => toast({ text: `Could not export (${error.message}).` }))
            }}
          >
            <Share size={20} />
          </button>
        )}
        {saved.chat.length > 0 && (
          <button
            type="button"
            className="h-11 px-2 text-soft underline"
            onClick={() => {
              endRun(key)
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
