// Dragging a card to another lane, with a mouse or a finger. The browser's own drag does nothing on most phones.
import { useEffect, useRef } from 'react'

const HOLD = 300
const SLACK = 8
const EDGE = 48

/** The nearest box around `from` that scrolls up and down. */
function scroller(from: HTMLElement | null): HTMLElement | null {
  if (!from || (from.scrollHeight > from.clientHeight && /auto|scroll/.test(getComputedStyle(from).overflowY))) return from
  return scroller(from.parentElement)
}

/**
 * For a box holding `[data-lane]` sections with `[data-item]` cards. A mouse drags at once; a finger holds
 * first, so that a swipe still scrolls. The lane under the card gets `data-over`.
 */
export function useLaneDrag<T extends HTMLElement>(onDrop: (itemId: string, laneId: string) => void) {
  const ref = useRef<T>(null)
  const drop = useRef(onDrop)
  drop.current = onDrop

  useEffect(() => {
    const box = ref.current
    if (!box) return
    let end: (() => void) | undefined
    let lifted = false

    const down = (e: PointerEvent) => {
      const pressed = e.target as Element
      const card = pressed.closest<HTMLElement>('[data-item]')
      // A card can hold a line to type in.
      if (!card || pressed.closest('input') || e.button !== 0 || !e.isPrimary) return
      end?.()
      const finger = e.pointerType === 'touch'
      const start = { x: e.clientX, y: e.clientY }
      let at = start
      let ghost: HTMLElement | undefined
      let over: HTMLElement | null = null
      let scrolling: ReturnType<typeof setInterval> | undefined
      let moved = false

      const follow = () => {
        if (!ghost) return
        ghost.style.transform = `translate(${at.x - start.x}px, ${at.y - start.y}px) rotate(2deg)`
        const lane = document.elementFromPoint(at.x, at.y)?.closest<HTMLElement>('[data-lane]') ?? null
        const next = lane && box.contains(lane) ? lane : null
        if (next !== over) {
          over?.removeAttribute('data-over')
          next?.setAttribute('data-over', '')
          over = next
        }
      }
      // Lanes and groups off the screen come into reach near an edge.
      const scroll = () => {
        const wide = box.getBoundingClientRect()
        const by = (from: number, to: number, p: number) => (p < from + EDGE ? -12 : p > to - EDGE ? 12 : 0)
        box.scrollLeft += by(wide.left, wide.right, at.x)
        const tall = scroller(box)
        if (tall) {
          const r = tall.getBoundingClientRect()
          tall.scrollTop += by(r.top, r.bottom, at.y)
        }
        follow()
      }
      const lift = () => {
        const r = card.getBoundingClientRect()
        ghost = card.cloneNode(true) as HTMLElement
        ghost.removeAttribute('data-item')
        ghost.setAttribute('aria-hidden', 'true')
      // Solid, so it reads over the cards it passes.
      ghost.classList.add('!bg-card')
        Object.assign(ghost.style, { position: 'fixed', left: `${r.left}px`, top: `${r.top}px`, width: `${r.width}px`, margin: '0', zIndex: '60', pointerEvents: 'none' })
        document.body.appendChild(ghost)
        card.style.opacity = '0.35'
        lifted = true
        scrolling = setInterval(scroll, 30)
        follow()
      }
      const hold = finger ? setTimeout(lift, HOLD) : undefined

      const move = (m: PointerEvent) => {
        if (m.pointerId !== e.pointerId) return
        at = { x: m.clientX, y: m.clientY }
        moved ||= Math.hypot(at.x - start.x, at.y - start.y) >= SLACK
        if (ghost) return follow()
        if (!moved) return
        // A finger that moves before the hold is scrolling.
        if (finger) stop()
        else lift()
      }
      const up = (u: PointerEvent) => {
        if (u.pointerId !== e.pointerId) return
        const lane = over
        const dragged = Boolean(ghost)
        stop()
        if (!dragged) return
        // Letting go of a drag is not a tap on the card.
        const swallow = (c: Event) => (c.stopPropagation(), c.preventDefault())
        window.addEventListener('click', swallow, { capture: true, once: true })
        setTimeout(() => window.removeEventListener('click', swallow, true))
        // Held and let go without moving: that asks for the menu.
        if (!moved) pressed.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: at.x, clientY: at.y }))
        else if (lane) drop.current(card.dataset.item!, lane.dataset.lane!)
      }
      const escape = (k: KeyboardEvent) => k.key === 'Escape' && stop()
      const stop = () => {
        clearTimeout(hold)
        clearInterval(scrolling)
        ghost?.remove()
        ghost = undefined
        over?.removeAttribute('data-over')
        over = null
        card.style.opacity = ''
        lifted = false
        window.removeEventListener('pointermove', move)
        window.removeEventListener('pointerup', up)
        window.removeEventListener('pointercancel', stop)
        window.removeEventListener('keydown', escape)
        end = undefined
      }
      end = stop
      window.addEventListener('pointermove', move)
      window.addEventListener('pointerup', up)
      window.addEventListener('pointercancel', stop)
      window.addEventListener('keydown', escape)
    }

    // Must be listening before the finger moves, or the page scrolls instead.
    const still = (t: TouchEvent) => lifted && t.preventDefault()
    const noMenu = (m: Event) => lifted && m.preventDefault()
    box.addEventListener('pointerdown', down)
    box.addEventListener('touchmove', still, { passive: false })
    box.addEventListener('contextmenu', noMenu)
    return () => {
      end?.()
      box.removeEventListener('pointerdown', down)
      box.removeEventListener('touchmove', still)
      box.removeEventListener('contextmenu', noMenu)
    }
  })
  return ref
}
