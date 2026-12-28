// One React page of an app, in its locked frame: compiled here each time, so the freeze guard is always in.
import { useEffect, useRef, useState } from 'react'
import type { BoardData } from '../../shared/types'
import { cleanSettings, converts } from '../columns/registry'
import { useRates } from '../columns/ui-registry'
import { useLocked } from '../parts/locked'
import { TrashPanel } from '../parts/trash'
import type { BoardActions } from '../views/contract'
import { trashCount, usesRates } from './functions'
import { fromPage, withSaved, type FromPage } from './messages'
import { boot, dataOf, themeNow } from './send'
import type { Worked } from './use-functions'

export interface PageProps {
  code: string
  /** Read out for the frame. */
  label: string
  /** Where this device keeps what the page saved. */
  appKey: string
  keys: Record<string, string>
  /** The one type of the level column this screen shows. */
  only?: string
  /** The board with the app's worked out values, which is what the page gets. */
  worked: Worked
  data: BoardData
  actions: BoardActions
  onOpen(itemId: string): void
  onScreen(screenId: string): void
  /** Offers "Fix it" beside what went wrong. */
  onProblem?(text: string): void
}

const button = 'h-11 flex-none rounded-full bg-accent px-5 font-semibold text-on-accent'

const savedOf = (appKey: string): Record<string, unknown> => {
  try {
    return JSON.parse(localStorage.getItem(`page:${appKey}`) ?? '{}') as Record<string, unknown>
  } catch {
    return {}
  }
}

export function Page(props: PageProps) {
  const flag = `opening:${props.appKey}`
  // Set when the last opening never answered: a page that froze the app must not do it again by itself.
  const [crashed, setCrashed] = useState(() => localStorage.getItem(flag) !== null)
  if (crashed)
    return (
      <div className="glass flex flex-col items-start gap-3 p-4">
        <p>This app did not open properly last time.</p>
        <button
          type="button"
          className={button}
          onClick={() => {
            localStorage.removeItem(flag)
            setCrashed(false)
          }}
        >
          Open anyway
        </button>
      </div>
    )
  return <Compiled key={props.code} {...props} />
}

function Problem({ text, onProblem }: { text: string; onProblem?(text: string): void }) {
  return (
    <div role="alert" className="glass flex flex-none flex-wrap items-center gap-3 p-4">
      <p dir="auto" className="min-w-0 flex-1 wrap-anywhere">
        {text}
      </p>
      {onProblem && (
        <button type="button" className={button} onClick={() => onProblem(text)}>
          Fix it
        </button>
      )}
    </div>
  )
}

function Compiled(props: PageProps) {
  const [made, setMade] = useState<{ js: string; css: string } | { error: string }>()
  useEffect(() => {
    let gone = false
    void import('./compile')
      .then((c) => c.compilePage(props.code))
      .then(
        (page) => !gone && setMade(page),
        (error: Error) => !gone && setMade({ error: error.message }),
      )
    return () => void (gone = true)
  }, [])
  if (!made) return <p className="text-soft">Opening…</p>
  if ('error' in made) return <Problem text={made.error} onProblem={props.onProblem} />
  return <Frame page={made} {...props} />
}

function Frame({ code, page, label, appKey, keys, only, worked, data, actions, onOpen, onScreen, onProblem }: PageProps & { page: { js: string; css: string } }) {
  const flag = `opening:${appKey}`
  const [problem, setProblem] = useState('')
  const [trash, setTrash] = useState(false)
  const [answered, setAnswered] = useState(false)
  // Gone before the frame answered means the person left or reloaded, not that the app froze.
  useEffect(() => {
    const left = () => localStorage.removeItem(flag)
    addEventListener('pagehide', left)
    return () => {
      removeEventListener('pagehide', left)
      left()
    }
  }, [])
  // An action answers later: by then the board and its actions may be newer.
  const latest = useRef({ data, actions })
  latest.current = { data, actions }
  const { ready, post, view, ask } = useLocked<FromPage>({
    src: '/page.html',
    schema: fromPage,
    data,
    actions,
    onOpen,
    start(post) {
      localStorage.setItem(flag, '1')
      setProblem('')
      void boot(post, page, worked.data, worked.keys, savedOf(appKey), only)
    },
    pong() {
      if (!ready) return
      localStorage.removeItem(flag)
      setAnswered(true)
    },
    said(message) {
      if (message.do === 'error') setProblem(message.text)
      else if (message.do === 'warn') console.warn(message.text)
      else if (message.do === 'save') localStorage.setItem(`page:${appKey}`, JSON.stringify(withSaved(savedOf(appKey), message.key, message.value)))
      else if (message.do === 'screen') onScreen(message.screen)
      else if (message.do === 'openTrash') setTrash(true)
      else if (message.do === 'run') {
        setProblem('')
        worked.run(message.name, message.input).then(
          ({ title, changes }) => {
            const go = () => latest.current.actions.applyChanges(changes, title)
            const count = trashCount(changes, latest.current.data)
            if (count > 1) ask(count, go)
            else go()
          },
          (error: Error) => setProblem(error.message),
        )
      } else if (message.do === 'money') {
        const column = data.columns.find((c) => c.id === message.column && c.type === 'money')
        const next = column && cleanSettings(column.type, { ...(column.settings as object), currency: message.currency, custom: message.custom })
        if (column && next) actions.setSettings(column.id, next)
      } else if (message.do === 'color') {
        const column = data.columns.find((c) => c.id === message.column)
        const options = (column?.settings as { options?: { id: string }[] } | undefined)?.options
        const next = column && options && cleanSettings(column.type, { ...(column.settings as object), options: options.map((o) => (o.id === message.option ? { ...o, color: message.color } : o)) })
        if (column && next) actions.setSettings(column.id, next)
      } else return false
      return true
    },
  })

  // Only for an app that converts: a price alone needs no rates.
  const known = useRates(data.columns.some(converts) || usesRates(code) || /<Converter\b|<ShowHide\b[^>]*\bcurrency=/.test(code))
  useEffect(() => {
    if (ready) post(dataOf(worked.data, worked.keys, only))
  }, [ready, worked.data.items, worked.data.columns, keys, known])
  useEffect(() => {
    if (!ready) return
    post(themeNow())
    const watch = new MutationObserver(() => post(themeNow()))
    watch.observe(document.documentElement, { attributes: true })
    return () => watch.disconnect()
  }, [ready])

  const missing = Object.keys(keys).filter((key) => !data.columns.some((c) => c.id === keys[key]) && new RegExp(`\\b${key}\\b`).test(code))
  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col gap-2">
      {missing.map((key) => (
        <p key={key} className="glass flex-none px-4 py-2">
          The column “{key}” this app uses was removed.
        </p>
      ))}
      {/* On top: the board's app button floats over the bottom. */}
      {worked.problems.map((text) => (
        <Problem key={text} text={text} onProblem={onProblem} />
      ))}
      {problem && <Problem text={problem} onProblem={onProblem} />}
      {!ready && !answered && !problem && <p className="text-soft">Opening…</p>}
      {view(label, { className: 'min-h-[50vh] w-full min-w-0 flex-1 border-0' })}
      {trash && <TrashPanel actions={actions} onClose={() => setTrash(false)} />}
    </div>
  )
}
