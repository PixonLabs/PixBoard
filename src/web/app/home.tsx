import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { Link, useLocation } from 'wouter'
import { api } from '../api'
import { ai } from '../platform/ai'
import { AppBadge } from '../ui/app-badge'
import { useToast } from '../ui/overlays'
import { Gear, Leave, Mark, Moon, Plus } from '../ui/icons'
import { useMenu } from '../ui/menu'
import { progressText, Squares } from '../ui/squares'
import { auth } from '../auth'
import { onDevice } from '../platform/server'
import { useBoardMenu } from './board-menu'
import { byRecent } from './recent'
import { statesOf } from './states'
import { useTheme } from './theme'

/** How many boards the main screen shows before you ask for the rest. */
const RECENT = 6

export function Home() {
  const boards = useQuery({ queryKey: ['boards'], queryFn: api.boards })
  const [, go] = useLocation()
  const client = useQueryClient()
  const [all, setAll] = useState(false)
  const recent = byRecent(boards.data ?? [])
  const shown = all ? recent : recent.slice(0, RECENT)
  const [theme, flipTheme] = useTheme()
  const menu = useMenu()
  const boardMenu = useBoardMenu()
  const changeApp = async (app: { id: string; board: { id: string } }, body: { name?: string; removed?: boolean }) => {
    try {
      await api.updateApp(app.id, body)
    } catch {
      return toast({ text: 'The app was not changed. Try again.' })
    }
    client.removeQueries({ queryKey: ['board', app.board.id] })
    await client.invalidateQueries({ queryKey: ['boards'] })
    if (body.removed) toast({ text: 'App deleted. The items stay on the board.', undo: () => void changeApp(app, { removed: false }) })
  }
  const toast = useToast()
  return (
    <main className="mx-auto flex w-full max-w-[1120px] min-[1600px]:[zoom:1.25] flex-col gap-5 px-10 pt-[max(0.5rem,calc(2rem-var(--bar)))] pb-14 max-md:gap-4 max-md:px-5 max-md:pt-[max(1.25rem,env(safe-area-inset-top))] max-md:text-base">
      <div className="-me-2.5 flex items-center md:hidden">
        <Mark />
        <span className="flex-1 ps-2 text-[28px] font-bold tracking-tight">PixBoard</span>
        <button type="button" onClick={flipTheme} aria-label={theme === 'dark' ? 'Light mode' : 'Dark mode'} className="grid size-11 place-items-center">
          <Moon />
        </button>
        <Link href="/settings" aria-label="Settings" className="grid size-11 place-items-center">
          <Gear />
        </Link>
        {!onDevice && (
          <button type="button" onClick={() => void auth.signOut()} aria-label="Sign out" className="grid size-11 place-items-center">
            <Leave />
          </button>
        )}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-[34px] leading-tight font-bold tracking-tight max-md:text-[24px]">{boards.data?.length === 0 ? 'Start your first board' : 'Recent boards'}</h1>
        <Link href="/new" className="flex h-12 items-center gap-2 rounded-full bg-accent px-5 font-semibold text-on-accent">
          <Plus />
          New board
        </Link>
      </div>
      {boards.isPending && <p className="text-soft">Loading your boards…</p>}
      {boards.isError && (
        <p>
          Your boards did not load.{' '}
          <button type="button" onClick={() => boards.refetch()} className="h-11 font-semibold underline">
            Load again
          </button>
        </p>
      )}
      <div className="grid grid-cols-[repeat(auto-fill,minmax(min(320px,100%),1fr))] gap-4">
        {shown.map((b) => (
          <button key={b.id} type="button" onClick={() => go(`/b/${b.id}`)} onContextMenu={menu(() => boardMenu.menu(b))} className="flex flex-col justify-between gap-5 glass p-[22px] max-md:gap-4 max-md:p-[18px]">
            <span className="md:min-h-15">
              <Squares states={statesOf(b)} size={26} max={60} />
            </span>
            <span className="flex w-full items-baseline justify-between gap-3">
              <span dir="auto" className="min-w-0 truncate text-[19px] font-semibold">
                {b.name}
              </span>
              <span className="flex-none text-soft">{progressText(statesOf(b))}</span>
            </span>
          </button>
        ))}
      </div>
      {(() => {
        const apps = recent.flatMap((b) => b.apps.map((a) => ({ ...a, board: b })))
        return (
          (ai || apps.length > 0) && (
            <section aria-label="Mini apps" className="flex flex-col gap-3 pt-3">
              <div className="flex items-center justify-between gap-3">
                <h2 className="text-[24px] font-bold tracking-tight max-md:text-[20px]">Mini apps</h2>
                {ai && (
                  <Link href="/build/new" className="glass flex h-11 items-center gap-2 !rounded-full px-4 font-semibold">
                    <Plus />
                    New app
                  </Link>
                )}
              </div>
              <div className="grid grid-cols-[repeat(auto-fill,minmax(min(320px,100%),1fr))] gap-3">
                {apps.map((a) => (
                  <button
                    key={a.id}
                    type="button"
                    onClick={async () => {
                      await api.updateBoard(a.board.id, { view: `app:${a.id}` }).catch(console.error)
                      client.removeQueries({ queryKey: ['board', a.board.id] })
                      go(`/b/${a.board.id}`)
                    }}
                    onContextMenu={menu(() => [
                      { label: 'Rename', rename: { value: a.name, max: 80, save: (name) => void changeApp(a, { name }) } },
                      { label: 'Delete app', run: () => void changeApp(a, { removed: true }) },
                    ])}
                    className="glass flex items-center gap-3 p-4"
                  >
                    <AppBadge />
                    <span className="flex min-w-0 flex-col">
                      <span dir="auto" className="truncate font-semibold">
                        {a.name}
                      </span>
                      <span dir="auto" className="truncate text-sm text-soft">
                        On the board {a.board.name}
                      </span>
                    </span>
                  </button>
                ))}
              </div>
            </section>
          )
        )
      })()}
      {recent.length > RECENT && (
        <button type="button" onClick={() => setAll(!all)} className="h-11 self-start font-semibold underline">
          {all ? 'Show fewer' : `Show all ${recent.length} boards`}
        </button>
      )}
    </main>
  )
}
