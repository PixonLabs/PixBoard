import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { Close } from './icons'

const phone = typeof window === 'undefined' ? null : window.matchMedia('(max-width: 767px)')
export const useIsPhone = () =>
  useSyncExternalStore(
    (changed) => {
      phone?.addEventListener('change', changed)
      return () => phone?.removeEventListener('change', changed)
    },
    () => phone?.matches ?? false,
  )

/** A small menu under a cell. Closes on Escape, on a click outside and on scroll. */
export function Popover({ anchor, point, onClose, children }: { anchor: HTMLElement; point?: { x: number; y: number }; onClose(): void; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null)
  const [at, setAt] = useState<{ left: number; top: number }>({ left: 0, top: 0 })
  useLayoutEffect(() => {
    const a = point ? { left: point.x, top: point.y, bottom: point.y } : anchor.getBoundingClientRect()
    const b = box.current!.getBoundingClientRect()
    const below = a.bottom + 4
    setAt({
      left: Math.max(8, Math.min(a.left, innerWidth - b.width - 8)),
      top: below + b.height > innerHeight - 8 ? Math.max(8, a.top - b.height - 4) : below,
    })
    box.current!.querySelector<HTMLElement>('button, input')?.focus({ preventScroll: true })
    return () => anchor.focus({ preventScroll: true })
  }, [anchor, point])
  useEffect(() => {
    const outside = (e: Event) => !box.current?.contains(e.target as Node) && onClose()
    document.addEventListener('pointerdown', outside)
    document.addEventListener('scroll', outside, true)
    return () => {
      document.removeEventListener('pointerdown', outside)
      document.removeEventListener('scroll', outside, true)
    }
  }, [onClose])
  return createPortal(
    <div
      ref={box}
      role="dialog"
      className="fixed z-50 flex max-h-80 w-56 flex-col gap-1.5 overflow-y-auto rounded-lg border border-line bg-card p-2 shadow-[0_12px_32px_rgb(0_0_0/0.22)]"
      style={at}
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.stopPropagation()
          onClose()
        }
        // A select keeps its arrows.
        if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && !(e.target instanceof HTMLSelectElement)) {
          e.preventDefault()
          const stops = [...box.current!.querySelectorAll<HTMLElement>('button, input')]
          const next = stops.indexOf(document.activeElement as HTMLElement) + (e.key === 'ArrowDown' ? 1 : -1)
          stops[(next + stops.length) % stops.length]?.focus()
        }
      }}
    >
      {children}
    </div>,
    document.body,
  )
}

/** Details beside the board on a desktop, and a bottom sheet on a phone. */
export function Panel({ label, head, onClose, children }: { label: string; head: ReactNode; onClose(): void; children: ReactNode }) {
  const isPhone = useIsPhone()
  const dialog = useRef<HTMLDialogElement>(null)
  const aside = useRef<HTMLElement>(null)
  useEffect(() => {
    if (isPhone) {
      if (!dialog.current?.open) dialog.current?.showModal()
      return
    }
    const before = document.activeElement as HTMLElement | null
    aside.current?.focus()
    return () => before?.focus?.({ preventScroll: true })
  }, [isPhone])
  const inside = (
    <>
      <div className="flex items-center gap-2">
        <div className="min-w-0 flex-1">{head}</div>
        <button type="button" onClick={onClose} aria-label="Close" className="-me-2.5 grid size-11 flex-none place-items-center">
          <Close />
        </button>
      </div>
      {children}
    </>
  )
  if (isPhone) {
    return (
      <dialog
        ref={dialog}
        aria-label={label}
        onCancel={(e) => {
          e.preventDefault()
          onClose()
        }}
        onClick={(e) => e.target === dialog.current && onClose()}
        className="sheet fixed inset-x-0 top-auto bottom-0 m-0 max-h-[85dvh] w-full max-w-none overflow-y-auto rounded-t-2xl bg-card p-0 text-ink"
      >
        <div className="flex flex-col gap-4 px-5 pt-3 pb-8">{inside}</div>
      </dialog>
    )
  }
  // Outside the page, so a page that is zoomed does not zoom the panel.
  return createPortal(
    <aside
      ref={aside}
      tabIndex={-1}
      aria-label={label}
      onKeyDown={(e) => e.key === 'Escape' && onClose()}
      className="fixed top-[var(--bar)] bottom-0 end-0 z-30 flex w-[400px] max-w-full flex-col gap-5 overflow-y-auto border-s border-line bg-card px-6 pt-5 pb-8 shadow-[-24px_0_48px_rgb(0_0_0/0.14)] focus-visible:outline-none"
    >
      {inside}
    </aside>,
    document.body,
  )
}

interface Toast {
  text: string
  undo?: () => void
}
const ToastContext = createContext<(toast: Toast) => void>(() => {})
/** Shows a short message at the bottom, with Undo when there is something to undo. */
export const useToast = () => useContext(ToastContext)

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toast, setToast] = useState<Toast | null>(null)
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const show = useCallback((next: Toast) => {
    clearTimeout(timer.current)
    setToast(next)
    timer.current = setTimeout(() => setToast(null), 8000)
  }, [])
  return (
    <ToastContext value={show}>
      {children}
      <div role="status" className="pointer-events-none fixed inset-x-4 bottom-36 z-40 flex justify-center md:bottom-6">
        {toast && (
          <div className="pointer-events-auto flex min-h-13 max-w-full items-center gap-3 rounded-lg bg-ink py-1 ps-4 pe-2 text-card">
            <span className="min-w-0 py-2">{toast.text}</span>
            {toast.undo && (
              <button
                type="button"
                className="h-11 px-2.5 font-semibold underline"
                onClick={() => {
                  toast.undo!()
                  setToast(null)
                }}
              >
                Undo
              </button>
            )}
          </div>
        )}
      </div>
    </ToastContext>
  )
}
