// A locked frame and what the app does around any of them: its messages, its sign of life, and asking before a mass delete.
import { useEffect, useRef, useState, type IframeHTMLAttributes } from 'react'
import type { ZodType } from 'zod'
import type { DesktopBridge } from '../../shared/desktop'
import type { BoardData } from '../../shared/types'
import { Panel } from '../../web/ui/overlays'
import type { BoardActions } from '../views/contract'
import { limiter, obey, type FromFrame } from './html-frame'

/** Seconds without a sign of life before the frame is taken away. */
const SILENCE = 5
/** Longer before the first word: the frame still loads its own script. */
const LOADING = 30

export const stopFrames = () => (globalThis as { pixboardDesktop?: DesktopBridge }).pixboardDesktop?.stopFrames?.()

interface Options<M> {
  /** New source code means a new frame: give the component that calls this a key. */
  src: string
  /** Every message the frame may send. Anything else is dropped. */
  schema: ZodType<M>
  data: BoardData
  actions: BoardActions
  onOpen(itemId: string): void
  /** The empty frame asks for its code, once. */
  start(post: Post): void
  /** True when the message was handled here, else it goes to the board. */
  said?(message: M, post: Post): boolean
  pong?(): void
}
export type Post = (message: object, transfer?: Transferable[]) => void

export function useLocked<M extends { do: string }>(options: Options<M>) {
  const frame = useRef<HTMLIFrameElement>(null)
  const [ready, setReady] = useState(false)
  const [stuck, setStuck] = useState(false)
  const [round, setRound] = useState(0)
  const [ask, setAsk] = useState<{ count: number; yes: () => void }>()
  const allow = useRef(limiter())
  // The listener is set once, and always sees the board as it is now.
  const now = useRef(options)
  now.current = options
  const post = useRef<Post>((message, transfer) => frame.current?.contentWindow?.postMessage(message, '*', transfer)).current

  useEffect(() => {
    if (stuck) return
    setReady(false)
    let silent = SILENCE - LOADING
    let started = false
    const hear = (e: MessageEvent) => {
      if (!frame.current || e.source !== frame.current.contentWindow) return
      const o = now.current
      // The empty page asks for the code.
      if (e.data === 'code?') {
        silent = 0
        if (!started) o.start(post)
        started = true
        return
      }
      const parsed = o.schema.safeParse(e.data)
      if (!parsed.success) return
      const said = parsed.data
      silent = 0
      if (said.do === 'pong') return o.pong?.()
      if (!allow.current()) return
      if (said.do === 'ready') {
        setReady(true)
        post({ type: 'ping' })
      }
      if (o.said?.(said, post) || said.do === 'ready') return
      obey(said as unknown as FromFrame, o.data, o.actions, { open: o.onOpen, ask: (count, yes) => setAsk({ count, yes }) })
    }
    window.addEventListener('message', hear)
    // Counted in beats, not in time: a hidden window slows its timers and must not look stuck.
    const beat = setInterval(() => {
      if (++silent > SILENCE) {
        clearInterval(beat)
        // First end its process, else a loop goes on spinning after the frame is gone.
        return void Promise.resolve(stopFrames()).finally(() => setStuck(true))
      }
      post({ type: 'ping' })
    }, 1000)
    return () => {
      window.removeEventListener('message', hear)
      clearInterval(beat)
    }
  }, [stuck, round])

  const view = (title: string, props: IframeHTMLAttributes<HTMLIFrameElement>) =>
    stuck ? (
      <div className="glass flex flex-col items-start gap-3 p-4">
        <p>This screen stopped answering.</p>
        <button
          type="button"
          className="h-11 rounded-full bg-accent px-5 font-semibold text-on-accent"
          onClick={() => {
            setStuck(false)
            setRound((n) => n + 1)
          }}
        >
          Reload
        </button>
      </div>
    ) : (
      <>
        {/* Never allow-same-origin: that would hand the code the whole app. */}
        <iframe key={round} ref={frame} src={options.src} sandbox="allow-scripts allow-forms" title={title} {...props} />
        {ask && <TrashAsk ask={ask} onClose={() => setAsk(undefined)} />}
      </>
    )
  return { ready: ready && !stuck, post, view, ask: (count: number, yes: () => void) => setAsk({ count, yes }) }
}

/** Asks before several items go to the trash. */
export function TrashAsk({ ask, onClose }: { ask: { count: number; yes: () => void }; onClose(): void }) {
  return (
    <Panel label="Move to the trash" onClose={onClose} head={<h2 className="text-xl font-semibold">Move to the trash</h2>}>
      <p>Move {ask.count} items to the trash?</p>
      <button
        type="button"
        className="h-12 flex-none rounded-full bg-accent text-center font-semibold text-on-accent"
        onClick={() => {
          ask.yes()
          onClose()
        }}
      >
        Move to the trash
      </button>
    </Panel>
  )
}
