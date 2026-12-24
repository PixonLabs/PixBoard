import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Link, useLocation } from 'wouter'
import { templates } from '../../blocks/templates/registry'
import type { Progress } from '../../shared/types'
import { api } from '../api'
import { summarize } from '../features/board/changes'
import { Gear, Leave, Mark, Moon } from '../ui/icons'
import { useToast } from '../ui/overlays'
import { progressText, PROGRESS_FILL, Squares } from '../ui/squares'
import { auth } from '../auth'
import { onDevice } from '../platform/server'
import { statesOf } from './states'
import { useTheme } from './theme'

const LETTERS: Record<string, Progress> = { t: 'todo', w: 'doing', s: 'stuck', d: 'done' }

function Picture({ rows }: { rows: string[] }) {
  return (
    <span aria-hidden className="grid flex-none grid-cols-6 gap-px">
      {rows.flatMap((row, y) => [...row].map((l, x) => <span key={`${x}-${y}`} className={`size-2.5 ${LETTERS[l] ? PROGRESS_FILL[LETTERS[l]] : ''}`} />))}
    </span>
  )
}

export function Home() {
  const boards = useQuery({ queryKey: ['boards'], queryFn: api.boards })
  const client = useQueryClient()
  const toast = useToast()
  const [, go] = useLocation()
  const [theme, flipTheme] = useTheme()
  const create = useMutation({
    mutationFn: (template: string) => api.createBoard({ id: crypto.randomUUID(), template }),
    onSuccess: (data) => {
      client.setQueryData(['board', data.board.id], data)
      client.setQueryData(['boards'], [...(boards.data ?? []), summarize(data)])
      go(`/b/${data.board.id}`)
    },
    onError: () => toast({ text: 'The board was not created. Check your connection and try again.' }),
  })
  return (
    <main className="flex max-w-[1120px] flex-col gap-5 px-10 pt-8 pb-14 max-md:gap-4 max-md:px-5 max-md:pt-[max(1.25rem,env(safe-area-inset-top))] max-md:text-base">
      <div className="-me-2.5 flex items-center md:hidden">
        <Mark className="text-ink" />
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
      <h1 className="text-[34px] leading-tight font-bold tracking-tight max-md:sr-only">All boards</h1>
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
        {boards.data?.map((b) => (
          <button key={b.id} type="button" onClick={() => go(`/b/${b.id}`)} className="flex flex-col justify-between gap-5 rounded-lg border border-line bg-card p-[22px] max-md:gap-4 max-md:p-[18px]">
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
      <h2 className="mt-4 text-[21px] font-semibold max-md:text-[19px]">{boards.data?.length === 0 ? 'Start your first board' : 'Start a new board'}</h2>
      <div className="grid grid-cols-[repeat(auto-fit,minmax(min(280px,100%),1fr))] gap-3">
        {templates.map((t) => (
          <button key={t.id} type="button" disabled={create.isPending} onClick={() => create.mutate(t.id)} className="flex items-center gap-4 rounded-lg border border-line bg-card p-4">
            <Picture rows={t.picture} />
            <span className="flex flex-col gap-1">
              <span className="font-semibold">{t.name}</span>
              <span className="text-sm text-soft">{t.hint}</span>
            </span>
          </button>
        ))}
      </div>
    </main>
  )
}
