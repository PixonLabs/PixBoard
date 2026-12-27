import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useRef, useState } from 'react'
import { useLocation } from 'wouter'
import { AppView } from '../../../blocks/pages/app'
import { Table } from '../../../blocks/parts/basic'
import { anyApp, withKeys } from '../../../shared/mini-app'
import type { BoardData, Item } from '../../../shared/types'
import { api, ApiError } from '../../api'
import { Models, swapOn, useModels } from '../../app/models'
import { forgetRating, lessonOf, ratings, remember } from '../../app/ratings'
import { ai } from '../../platform/ai'
import { exportText } from '../../platform/export-file'
import { Back, Close, Share } from '../../ui/icons'
import { useIsPhone, useToast } from '../../ui/overlays'
import { forgetFailures } from '../board/allowed'
import { ItemPanel } from '../board/item-panel'
import { useRules } from '../board/use-rules'
import { exchange, forModel, mistake, ratedBy, reviewOf, rewind, transcript, userMessage } from './chat'
import { ChatMessages, Steps, TwoSteps, type ChatActions } from './chat-messages'
import { changesBetween, KeepSheet } from './keep-sheet'
import { editRun, endRun, runOf, startRun, useRun, type Typed } from './runs'
import { turn } from './turn'
import { fromAnswer, keptItems, useDraft, type Said, type Saved } from './use-draft'

const REMEMBERED = 'Remembered for your next apps. You can see it in Settings.'

/** Also in the field on the New board screen. */
const MOST = 6000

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
    app: anyApp.safeParse(existing?.definition).data ?? null,
    columns: board?.columns ?? [],
    items: [],
    chat: [],
    boardId: board?.board.id ?? crypto.randomUUID(),
    appId: appId ?? crypto.randomUUID(),
  })
  const run = useRun(key)
  const { saved, data, preview: shownData, actions: plain, update, forget } = useDraft(key, start, board, run?.data, (change) => editRun(key, change))
  // Nothing is real here, so rules run without asking.
  const { actions, dialog } = useRules(data, plain, saved.app && saved.app.format !== 1 && saved.app.functions ? [{ id: saved.appId, app: saved.app }] : [], false)
  // Opening an app to change it gives a rule that was switched off another go.
  useEffect(() => {
    if (appId) forgetFailures(appId)
  }, [])
  const [text, setText] = useState(() => (history.state as { prompt?: string } | null)?.prompt ?? '')
  const working = run?.working ?? false
  const problem = run?.problem ?? ''
  const steps = run?.steps ?? []
  /** On a phone, the chat is over the app and its data. */
  const [chatting, setChatting] = useState(true)
  /** The tab the person picked since their last message. */
  const [picked, setPicked] = useState<'app' | 'data'>()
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
    const next = JSON.parse(localStorage.getItem(key) ?? 'null') as Saved | null
    if (next) {
      if (JSON.stringify(next.app) !== JSON.stringify(saved.app)) setUnseen(true)
      update(() => next)
    }
    endRun(key)
  }, [run])
  const current = data.items.find((i) => i.id === openItem)
  const input = useRef<HTMLTextAreaElement>(null)

  /** `at` asks again from that message on, replacing it and what came after. */
  const send = (said: string, { at, replyTo, review }: { at?: number; replyTo?: string; review?: Said['review'] } = {}) => {
    // Asking a review again, edited or not, keeps it a review.
    const reviewed = review ?? (at === undefined ? undefined : saved.chat[at]!.review)
    if ((!said.trim() && !reviewed) || runOf(key)?.working) return
    const base = at === undefined ? saved : rewind(saved, at)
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
    setPicked(undefined)
    const table = { app: base.app, columns: base.columns, items: base.items }
    const before = { app: base.app, columns: base.columns, samples: base.items.filter(fromAnswer) }
    const about = { name: base.name, groupId: data.groups[0]!.id, wantSamples: !board && !base.app, onBoard: Boolean(board), lessons }
    const asSent = { columns: JSON.stringify(saved.columns), items: saved.items }
    /** What an answer's table does to the one there was when it was asked for. */
    const diff = (next: { items: Item[] }) => {
      const had = new Set(asSent.items.map((i) => i.id))
      const has = new Set(next.items.map((i) => i.id))
      return { added: next.items.filter((i) => !had.has(i.id)), gone: asSent.items.filter((i) => fromAnswer(i) && !has.has(i.id)).map((i) => i.id) }
    }
    void startRun(key, { pending: at === undefined ? undefined : chat, typed }, async ({ step, show, took, steps }) => {
      let written = false
      let columnsAsBefore = false
      const card: { data?: string; page?: string } = {}
      show({ card })
      const answered = await turn(ai!, table, about, forModel(chat), swapOn(), {
        step,
        data(draft, words) {
          columnsAsBefore = JSON.stringify(draft.columns) === asSent.columns
          written = true
          card.data = words
          show({ card: { ...card }, data: { columns: draft.columns, ...diff(draft) } })
        },
        page: (words) => show({ card: { ...card, page: words } }),
      })
      const { draft, say, changed } = answered
      return (s, live) => {
        // With the person's own edits since the first step.
        const { added, gone } = (written && live) || diff(draft)
        return {
          ...s,
          app: draft.app,
          // Columns the answer left alone keep what was done to them meanwhile.
          columns: columnsAsBefore ? s.columns : (live?.columns ?? draft.columns),
          name: board ? s.name : (draft.app?.name ?? s.name),
          items: [...s.items.filter((i) => !gone.includes(i.id)), ...added],
          chat: [...chat, { role: 'assistant', text: say, changed, card: answered.card, before, steps, took: took() }],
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
      update((s) => rewind(s, from))
    },
  }
  const shown = run?.pending ?? saved.chat
  const unanswered = !working && !problem && shown.at(-1)?.role === 'user'

  const given = saved.items.filter((i) => i.id.startsWith('given-')).length
  const keep = async (agreed: Set<string>, addItems: boolean) => {
    const changes = changesBetween(board?.columns ?? [], saved.columns)
    // A rename without a tick keeps the old name.
    const columns = saved.columns.map((c) => {
      const old = changes.renamed.find((r) => r.column.id === c.id)
      return old && !agreed.has(c.id) ? { ...c, name: old.from } : c
    })
    const removed = changes.removed.filter((c) => agreed.has(c.id)).map((c) => c.id)
    // The board's columns after this, also the ones whose removal was not agreed to.
    const after = [...columns, ...changes.removed.filter((c) => !agreed.has(c.id))]
    const app = saved.app!
    // A page's name for a column that is not there any more would be refused.
    const definition = app.format !== 1 ? withKeys(app, Object.fromEntries(Object.entries(app.keys).filter(([, id]) => after.some((c) => c.id === id)))) : app
    setBusy(true)
    try {
      await api.keepApp({
        boardId: saved.boardId,
        newBoard: board ? undefined : saved.name,
        app: { id: saved.appId, name: app.name, definition },
        columns: columns.map(({ id, type, name, settings, position }) => ({ id, type, name, settings, position })),
        removed,
        items: keptItems(after, saved.items, !board, addItems).map(({ id, name, position, values }) => ({ id, name, position, values })),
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
  const noModel = models.data?.length === 0
  useEffect(() => {
    // The model form is read from its top.
    if (noModel) return
    // Braces matter: newer Chrome's scrollTo returns a promise, which React would call as a cleanup.
    list.current?.scrollTo({ top: list.current.scrollHeight })
    // Reviewing the last answer opens a line that would cover its buttons.
  }, [shown.length, working, problem, steps.length, run?.card?.page, chatting, noModel, reviewing === shown.length - 1])
  const chat = (
    <section aria-label="Chat" className="glass flex min-h-0 flex-1 flex-col p-3 md:w-[360px] md:flex-none">
      <div ref={list} className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto pb-3">
        {noModel ? (
          <>
            <p className="font-semibold">{text ? 'This needs an AI model. Add one, and your message is ready to send:' : 'First, add your AI model.'}</p>
            {text && (
              <p dir="auto" className="self-end rounded-2xl bg-ink px-4 py-2.5 whitespace-pre-wrap text-card">
                {text}
              </p>
            )}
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
        {working && run?.card && <TwoSteps {...run.card} />}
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
          className="flex items-end gap-2"
          onSubmit={(e) => {
            e.preventDefault()
            send(text, { at: editing, replyTo: quote, review: reviewing === undefined ? undefined : reviewOf(saved.chat, reviewing) })
          }}
        >
          <textarea
            ref={input}
            dir="auto"
            rows={1}
            aria-label="Message"
            placeholder={reviewing !== undefined ? 'What did you want?' : existing || saved.chat.length ? 'Ask for a change' : 'Describe your app'}
            value={text}
            onChange={(e) => setText(e.target.value)}
            maxLength={MOST}
            // A phone's Enter makes a new line: it has the button to send.
            onKeyDown={(e) => {
              if (e.key !== 'Enter' || e.shiftKey || e.nativeEvent.isComposing || isPhone) return
              e.preventDefault()
              e.currentTarget.form!.requestSubmit()
            }}
            className="field-sizing-content max-h-40 min-h-12 min-w-0 flex-1 resize-none rounded-3xl bg-ink/8 px-4 py-3"
          />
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
  // The table shows by itself while the first page of an app is being written.
  const view = picked ?? (!saved.app && (run?.data || saved.items.length) ? 'data' : 'app')
  const seesApp = view === 'app' && !(isPhone && chatting)
  useEffect(() => {
    if (seesApp) setUnseen(false)
  }, [seesApp, unseen])
  const tabs = (names: ('chat' | 'app' | 'data')[], className: string) => (
    <div role="group" aria-label="Builder" className={`glass flex flex-none gap-1 p-1 ${className}`}>
      {names.map((t) => {
        const on = isPhone && chatting ? t === 'chat' : t === view
        return (
          <button
            key={t}
            type="button"
            aria-pressed={on}
            onClick={() => {
              setChatting(t === 'chat')
              if (t !== 'chat') setPicked(t)
            }}
            className="h-11 flex-1 rounded-full px-5 text-center font-medium capitalize aria-pressed:bg-ink aria-pressed:text-card"
          >
            {t}
            {t === 'app' && isPhone && unseen && !on && <span aria-label="changed" className="ms-1.5 inline-block size-2 rounded-full bg-accent" />}
          </button>
        )
      })}
    </div>
  )
  const problemToAI = (found: string) => {
    setChatting(true)
    const wish = `The page has an error: ${found.replace(/\.$/, '')}. Fix it.`
    if (noModel) setText(wish)
    else send(wish)
  }
  const preview = (
    <section aria-label="Preview" className="flex min-h-0 min-w-0 flex-1 flex-col gap-3 overflow-y-auto">
      {!isPhone && (
        <div className="flex flex-none flex-wrap items-center gap-3">
          {tabs(['app', 'data'], 'w-fit')}
          <p className="text-sm text-soft">{view === 'data' ? 'What is in your table. The app uses exactly this.' : 'Try anything: nothing is saved until you press Keep.'}</p>
        </div>
      )}
      {view === 'data' ? (
        data.items.length || data.columns.length ? (
          <div className="flex-none">
            <Table spec={{ id: 'data', type: 'table', columns: data.columns.map((c) => c.id) }} data={data} items={data.items} actions={actions} onOpen={setOpenItem} />
          </div>
        ) : (
          <p className="text-soft">Your table shows here.</p>
        )
      ) : saved.app ? (
        <AppView app={saved.app} appKey={`draft-${saved.appId}`} data={shownData} actions={actions} onOpen={setOpenItem} onProblem={working ? undefined : problemToAI} />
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
      {isPhone && tabs(['chat', 'app', 'data'], '')}
      {isPhone ? (
        chatting ? chat : preview
      ) : (
        <div className="flex min-h-0 flex-1 gap-4">
          {chat}
          {preview}
        </div>
      )}
      {dialog}
      {current && <ItemPanel key={current.id} data={data} item={current} actions={actions} onClose={() => setOpenItem(null)} onOpen={setOpenItem} />}
      {keeping && <KeepSheet changes={changesBetween(board?.columns ?? [], saved.columns)} items={given} samples={saved.items.some((i) => i.id.startsWith('sample-'))} busy={busy} newBoard={!board} onKeep={(agreed, addItems) => void keep(agreed, addItems)} onClose={() => setKeeping(false)} />}
    </main>
  )
}
