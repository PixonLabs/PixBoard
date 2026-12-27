import { useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { useLocation } from 'wouter'
import { AppView as Screens } from '../../../blocks/pages/app'
import { locked } from '../../../blocks/pages/send'
import { TrashPanel } from '../../../blocks/parts/trash'
import { anyApp, type SavedApp } from '../../../shared/mini-app'
import type { BoardData } from '../../../shared/types'
import { api } from '../../api'
import { ai } from '../../platform/ai'
import { AppBadge } from '../../ui/app-badge'
import { More } from '../../ui/icons'
import { Popover, useToast } from '../../ui/overlays'
import { mayRead } from './allowed'
import type { AllBoardActions } from './use-board'
import { AllowBox } from './use-rules'
import { useSources } from './use-sources'

/** A board seen as one of its mini apps. */
export function AppView({ saved, data, actions, onOpen }: { saved: SavedApp; data: BoardData; actions: AllBoardActions; onOpen(itemId: string): void }) {
  const [, go] = useLocation()
  const client = useQueryClient()
  const toast = useToast()
  const [anchor, setAnchor] = useState<HTMLElement | null>(null)
  const [trash, setTrash] = useState(false)
  const app = anyApp.safeParse(saved.definition).data
  // Pages fill what is left of the screen and scroll inside their frame.
  const paged = app && app.format !== 1
  const [, answered] = useState(0)
  const sources = useSources(app && app.format !== 1 && locked() ? app.sources : undefined, (url) => mayRead(saved.id, url))
  const builder = `/build/${data.board.id}/${saved.id}`
  const change = async (body: { name?: string; removed?: boolean }) => {
    try {
      await api.updateApp(saved.id, body)
      await client.invalidateQueries({ queryKey: ['board', data.board.id] })
      await client.invalidateQueries({ queryKey: ['boards'] })
    } catch (error) {
      console.error(error)
      toast({ text: 'The app was not changed. Try again.' })
    }
  }
  return (
    <div className={`flex flex-col gap-3 ${paged ? 'min-h-0 flex-1' : ''}`}>
      <div className="flex items-center gap-2">
        <h2 dir="auto" className="min-w-0 flex-1 truncate text-[22px] font-bold">
          {saved.name}
        </h2>
        <button type="button" aria-label="App menu" aria-haspopup="dialog" onClick={(e) => setAnchor(e.currentTarget)} className="grid size-11 place-items-center">
          <More />
        </button>
      </div>
      {anchor && (
        <Popover anchor={anchor} onClose={() => setAnchor(null)}>
          <input
            aria-label="App name"
            defaultValue={saved.name}
            maxLength={80}
            onKeyDown={(e) => {
              if (e.key !== 'Enter' || !e.currentTarget.value.trim()) return
              void change({ name: e.currentTarget.value.trim() })
              setAnchor(null)
            }}
            className="h-11 rounded bg-ground px-3"
          />
          <button
            type="button"
            onClick={() => {
              setAnchor(null)
              setTrash(true)
            }}
            className="h-11 px-2"
          >
            Trash
          </button>
          <button
            type="button"
            onClick={() => {
              setAnchor(null)
              void change({ removed: true }).then(() => toast({ text: `${saved.name} deleted. The items stay on the board.`, undo: () => void change({ removed: false }) }))
            }}
            className="h-11 px-2"
          >
            Delete app
          </button>
        </Popover>
      )}
      {trash && <TrashPanel actions={actions} onClose={() => setTrash(false)} />}
      {app && app.format !== 1 && locked() && <AllowBox key={saved.id} appId={saved.id} app={app} onAnswer={() => answered((n) => n + 1)} />}
      {app ? <Screens app={app} appKey={saved.id} sources={sources} data={data} actions={actions} onOpen={onOpen} onProblem={ai && ((text) => go(builder, { state: { prompt: `The page has an error: ${text.replace(/\.$/, '')}. Fix it.` } }))} /> : <p>Update PixBoard to open this app.</p>}
      {ai && (
        <button type="button" aria-label="Change this app" onClick={() => go(builder)} className={`fixed end-4 z-20 rounded-full shadow-[0_8px_24px_rgb(0_0_0/0.35)] md:bottom-6 ${app && app.format !== 1 ? 'bottom-6' : 'bottom-24'}`}>
          <AppBadge size={56} />
        </button>
      )}
    </div>
  )
}
