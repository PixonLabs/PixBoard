import { useEffect, useRef, useState } from 'react'
import type { DesktopBridge } from '../../shared/desktop'
import { Panel } from '../../web/ui/overlays'
import type { PartProps } from './contract'
import { framePage, fromFrame, limiter, obey } from './html-frame'

/** Custom screens run in the Linux and Windows apps only, so far. */
export const customScreens = () => 'pixboardDesktop' in globalThis

/** Seconds without a sign of life before the frame is taken away. */
const SILENCE = 5
const COLORS = ['ground', 'card', 'ink', 'soft', 'line', 'accent', 'on-accent']

export function Html({ spec, ...screen }: PartProps<'html'>) {
  if (!customScreens()) return <p className="glass p-4 text-soft">This screen works on your computer for now.</p>
  if (!spec.code) return <p className="glass p-4 text-soft">This screen is not made yet. Ask for it in the app's chat.</p>
  // New code starts in a new frame.
  return <Frame key={spec.code} code={spec.code} label={spec.about} {...screen} />
}

function Frame({ code, label, data, items, actions, onOpen }: { code: string; label: string } & Omit<PartProps<'html'>, 'spec'>) {
  const frame = useRef<HTMLIFrameElement>(null)
  const [ready, setReady] = useState(false)
  const [stuck, setStuck] = useState(false)
  const [round, setRound] = useState(0)
  const [ask, setAsk] = useState<{ count: number; yes: () => void }>()
  const silent = useRef(0)
  const allow = useRef(limiter())
  // The listener is set once, and always sees the board as it is now.
  const now = useRef({ data, actions, onOpen })
  now.current = { data, actions, onOpen }
  const send = (message: object) => frame.current?.contentWindow?.postMessage(message, '*')

  useEffect(() => {
    if (stuck) return
    setReady(false)
    silent.current = 0
    let written = false
    const hear = (e: MessageEvent) => {
      if (!frame.current || e.source !== frame.current.contentWindow) return
      // The empty page asks for the code.
      if (e.data === 'code?') {
        if (!written) frame.current.contentWindow!.postMessage({ type: 'code', page: framePage(code) }, '*')
        written = true
        return
      }
      const said = fromFrame.safeParse(e.data)
      if (!said.success) return
      silent.current = 0
      if (said.data.do === 'pong' || !allow.current()) return
      if (said.data.do === 'ready') return setReady(true)
      obey(said.data, now.current.data, now.current.actions, { open: now.current.onOpen, ask: (count, yes) => setAsk({ count, yes }) })
    }
    window.addEventListener('message', hear)
    // Counted in beats, not in time: a hidden window slows its timers and must not look stuck.
    const beat = setInterval(() => {
      if (++silent.current > SILENCE) {
        clearInterval(beat)
        // First end its process, else a loop goes on spinning after the frame is gone.
        const stop = (globalThis as { pixboardDesktop?: DesktopBridge }).pixboardDesktop?.stopFrames?.()
        return void Promise.resolve(stop).finally(() => setStuck(true))
      }
      send({ type: 'ping' })
    }, 1000)
    return () => {
      window.removeEventListener('message', hear)
      clearInterval(beat)
    }
  }, [code, stuck, round])

  // The board and the colors go in once the code listens, and again after each change.
  const [look, setLook] = useState(0)
  useEffect(() => {
    const watch = new MutationObserver(() => setLook((n) => n + 1))
    watch.observe(document.documentElement, { attributes: true })
    return () => watch.disconnect()
  }, [])
  useEffect(() => {
    if (!ready) return
    const style = getComputedStyle(document.documentElement)
    const colors = Object.fromEntries(COLORS.map((c) => [c, style.getPropertyValue(`--${c}`).trim()]))
    const columns = data.columns.map(({ id, type, name, settings }) => ({ id, type, name, settings }))
    send({ type: 'data', data: { columns, items: items.map(({ id, name, values }) => ({ id, name, values })), colors, dark: style.colorScheme === 'dark', rtl: document.documentElement.dir === 'rtl' } })
  }, [ready, items, data.columns, look])

  if (stuck)
    return (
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
    )
  return (
    <>
      {/* Never allow-same-origin: that would hand the code the whole app. */}
      <iframe key={round} ref={frame} src="/mini.html" sandbox="allow-scripts" title={label} className="glass h-[70vh] w-full min-w-0 border-0" />
      {ask && (
        <Panel label="Move to the trash" onClose={() => setAsk(undefined)} head={<h2 className="text-xl font-semibold">Move to the trash</h2>}>
          <p>Move {ask.count} items to the trash?</p>
          <button
            type="button"
            className="h-12 flex-none rounded-full bg-accent text-center font-semibold text-on-accent"
            onClick={() => {
              ask.yes()
              setAsk(undefined)
            }}
          >
            Move to the trash
          </button>
        </Panel>
      )}
    </>
  )
}
