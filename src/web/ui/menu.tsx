// The menu that a right click opens, or holding a finger. Android and every browser send both as `contextmenu`.
import { createContext, useContext, useState, type MouseEvent, type ReactNode } from 'react'
import type { Item } from '../../shared/types'
import { Popover } from './overlays'

export interface MenuAction {
  label: string
  run?(): void
  /** Asks in the menu for new text. */
  rename?: { value: string; max?: number; save(text: string): unknown }
  /** Shown in place of the menu, to pick one. */
  choices?: { label: string; run(): void }[]
  /** Takes a second press, with these words. */
  sure?: string
  disabled?: boolean
}

type Open = (actions: () => MenuAction[]) => (event: MouseEvent<Element>) => void
const MenuContext = createContext<Open>(() => () => {})
/** `onContextMenu={menu(() => actions)}`, and the same for the click of a button that shows the menu. */
export const useMenu = () => useContext(MenuContext)

// A name that is being typed in keeps the system's own menu, for copy and paste. The press itself focuses it, so ask before.
let focused: Element | null = null
if (typeof document !== 'undefined') document.addEventListener('pointerdown', () => (focused = document.activeElement), true)

interface State {
  anchor: HTMLElement
  point?: { x: number; y: number }
  actions: MenuAction[]
}

export function MenuProvider({ children }: { children: ReactNode }) {
  const [menu, setMenu] = useState<State | null>(null)
  const [chosen, setChosen] = useState<MenuAction | null>(null)
  const open: Open = (actions) => (e) => {
    // Someone nearer the press already took it, or a card is being dragged.
    if (e.defaultPrevented) return
    const field = (e.target as Element).closest('input, textarea, select')
    if (field && (!field.hasAttribute('data-menu') || field === focused)) return
    e.preventDefault()
    setChosen(null)
    // A keyboard's click has no place of its own.
    setMenu({ anchor: e.currentTarget as HTMLElement, point: e.clientX || e.clientY ? { x: e.clientX, y: e.clientY } : undefined, actions: actions() })
  }
  const close = () => setMenu(null)
  const row = 'h-11 flex-none rounded-[5px] bg-ground px-3 text-start font-medium disabled:text-soft'
  return (
    <MenuContext value={open}>
      {children}
      {menu && (
        <Popover anchor={menu.anchor} point={menu.point} onClose={close}>
          {chosen?.rename ? (
            <form
              key="rename"
              className="flex flex-col gap-1.5"
              onSubmit={(e) => {
                e.preventDefault()
                const text = String(new FormData(e.currentTarget).get('name')).trim()
                if (text && text !== chosen.rename!.value) chosen.rename!.save(text)
                close()
              }}
            >
              <input autoFocus dir="auto" name="name" aria-label="New name" enterKeyHint="done" maxLength={chosen.rename.max ?? 200} defaultValue={chosen.rename.value} onFocus={(e) => e.target.select()} className="h-11 rounded bg-ground px-3" />
              <button type="submit" className="h-11 rounded-full bg-accent text-center font-semibold text-on-accent">
                Save
              </button>
            </form>
          ) : (
            (chosen?.choices ?? menu.actions).map((a: MenuAction) => (
              <button
                key={a.label}
                type="button"
                disabled={a.disabled}
                className={row}
                onClick={() => {
                  if (a.rename || a.choices || (a.sure && chosen !== a)) return setChosen(a)
                  close()
                  a.run?.()
                }}
              >
                {chosen === a ? a.sure : a.label}
              </button>
            ))
          )}
        </Popover>
      )}
    </MenuContext>
  )
}

/** What you can do with an item, wherever it shows. */
export const itemMenu = (item: Item, actions: { renameItem(id: string, name: string): void; removeItem(item: Item): void }, onOpen: (id: string) => void): MenuAction[] => [
  { label: 'Open', run: () => onOpen(item.id) },
  { label: 'Rename', rename: { value: item.name, save: (name) => actions.renameItem(item.id, name) } },
  { label: 'Delete item', run: () => actions.removeItem(item) },
]
