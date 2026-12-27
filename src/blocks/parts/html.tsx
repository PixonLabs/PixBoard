import { useEffect, useState } from 'react'
import type { PartProps } from './contract'
import { framePage, fromFrame } from './html-frame'
import { useLocked } from './locked'

/** Custom screens run in the Linux and Windows apps only, so far. */
export const customScreens = () => 'pixboardDesktop' in globalThis

const COLORS = ['ground', 'card', 'ink', 'soft', 'line', 'accent', 'on-accent']

export function Html({ spec, ...screen }: PartProps<'html'>) {
  if (!customScreens()) return <p className="glass p-4 text-soft">This screen works on your computer for now.</p>
  if (!spec.code) return <p className="glass p-4 text-soft">This screen is not made yet. Ask for it in the app's chat.</p>
  // New code starts in a new frame.
  return <Frame key={spec.code} code={spec.code} label={spec.about} {...screen} />
}

function Frame({ code, label, data, items, actions, onOpen }: { code: string; label: string } & Omit<PartProps<'html'>, 'spec'>) {
  const { ready, post, view } = useLocked({ src: '/mini.html', schema: fromFrame, data, actions, onOpen, start: (post) => post({ type: 'code', page: framePage(code) }) })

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
    post({ type: 'data', data: { columns, items: items.map(({ id, name, values }) => ({ id, name, values })), colors, dark: style.colorScheme === 'dark', rtl: document.documentElement.dir === 'rtl' } })
  }, [ready, items, data.columns, look])

  return view(label, { className: 'glass h-[70vh] w-full min-w-0 border-0' })
}
