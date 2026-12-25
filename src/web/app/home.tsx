import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { Link, useLocation } from 'wouter'
import { api } from '../api'
import { Gear, Leave, Mark, Moon, Plus } from '../ui/icons'
import { progressText, Squares } from '../ui/squares'
import { auth } from '../auth'
import { onDevice } from '../platform/server'
import { byRecent } from './recent'
import { statesOf } from './states'
import { useTheme } from './theme'

/** How many boards the main screen shows before you ask for the rest. */
const RECENT = 6

export function Home() {
  const boards = useQuery({ queryKey: ['boards'], queryFn: api.boards })
  const [, go] = useLocation()
  const [all, setAll] = useState(false)
  const recent = byRecent(boards.data ?? [])
  const shown = all ? recent : recent.slice(0, RECENT)
  const [theme, flipTheme] = useTheme()
  return (
    <main className="flex max-w-[1120px] flex-col gap-5 px-10 pt-8 pb-14 max-md:gap-4 max-md:px-5 max-md:pt-[max(1.25rem,env(safe-area-inset-top))] max-md:text-base">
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
          <button key={b.id} type="button" onClick={() => go(`/b/${b.id}`)} className="flex flex-col justify-between gap-5 glass p-[22px] max-md:gap-4 max-md:p-[18px]">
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
      {recent.length > RECENT && (
        <button type="button" onClick={() => setAll(!all)} className="h-11 self-start font-semibold underline">
          {all ? 'Show fewer' : `Show all ${recent.length} boards`}
        </button>
      )}
    </main>
  )
}
