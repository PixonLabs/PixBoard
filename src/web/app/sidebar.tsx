import { useQuery } from '@tanstack/react-query'
import { Link, useRoute } from 'wouter'
import { api } from '../api'
import { auth } from '../auth'
import { onDevice } from '../platform/server'
import { Boards, Gear, Leave, Mark, Moon } from '../ui/icons'
import { useMenu } from '../ui/menu'
import { Squares } from '../ui/squares'
import { useBoardMenu } from './board-menu'
import { statesOf } from './states'
import { useTheme } from './theme'

export function Sidebar() {
  const boards = useQuery({ queryKey: ['boards'], queryFn: api.boards })
  const [onBoard, params] = useRoute('/b/:id')
  const [onSettings] = useRoute('/settings/*?')
  const [theme, flipTheme] = useTheme()
  const menu = useMenu()
  const boardMenu = useBoardMenu()
  const row = 'flex items-center gap-3 rounded-2xl px-2.5'
  return (
    <nav aria-label="Boards" className="glass sticky top-3 z-30 mt-[calc(0.75rem-var(--bar))] mb-3 ms-3 flex h-[calc(100dvh-1.5rem)] w-[clamp(14.75rem,22vw,26rem)] flex-none flex-col gap-6 overflow-y-auto px-3.5 py-6 max-md:hidden">
      <div className="flex items-center gap-3 px-2.5 [app-region:drag]">
        <Mark />
        <span className="text-[21px] font-bold tracking-tight">PixBoard</span>
      </div>
      <div className="flex flex-col gap-1">
        <Link href="/" className={`${row} h-11 flex-none font-medium ${onBoard || onSettings ? '' : 'bg-ink/10'}`}>
          <Boards />
          Home
        </Link>
        {boards.data?.map((b) => (
          <Link key={b.id} href={`/b/${b.id}`} onContextMenu={menu(() => boardMenu.menu(b))} aria-current={params?.id === b.id ? 'page' : undefined} className="flex flex-none flex-col gap-2 rounded-2xl px-2.5 py-3 aria-[current=page]:bg-ink/10">
            <span dir="auto" className="truncate font-medium">
              {b.name}
            </span>
            {b.states.length > 0 && <Squares states={statesOf(b)} size={9} max={51} />}
          </Link>
        ))}
      </div>
      <div className="mt-auto flex flex-col">
        <button type="button" onClick={flipTheme} className={`${row} h-11`}>
          <Moon />
          {theme === 'dark' ? 'Light mode' : 'Dark mode'}
        </button>
        <Link href="/settings" className={`${row} h-11 ${onSettings ? 'bg-ink/10' : ''}`}>
          <Gear />
          Settings
        </Link>
        {!onDevice && (
          <button type="button" onClick={() => void auth.signOut()} className={`${row} h-11`}>
            <Leave />
            Sign out
          </button>
        )}
      </div>
    </nav>
  )
}
