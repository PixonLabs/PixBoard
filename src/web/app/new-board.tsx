import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useRef } from 'react'
import { Link, useLocation } from 'wouter'
import { templates } from '../../blocks/templates/registry'
import { BOARD_FILE_SIZE, readBoardFile } from '../../shared/board-file'
import type { BoardData, BoardSummary, Progress } from '../../shared/types'
import { api } from '../api'
import { onAndroid } from '../platform/export-file'
import { pickDriveFile } from '../platform/google'
import { ai } from '../platform/ai'
import { summarize } from '../features/board/changes'
import { Back } from '../ui/icons'
import { useMenu } from '../ui/menu'
import { useToast } from '../ui/overlays'
import { PROGRESS_FILL } from '../ui/squares'

const LETTERS: Record<string, Progress> = { t: 'todo', w: 'doing', s: 'stuck', d: 'done' }

function Picture({ rows }: { rows: string[] }) {
  return (
    <span aria-hidden className="grid flex-none grid-cols-6 gap-px">
      {rows.flatMap((row, y) => [...row].map((l, x) => <span key={`${x}-${y}`} className={`size-2.5 ${LETTERS[l] ? PROGRESS_FILL[LETTERS[l]] : ''}`} />))}
    </span>
  )
}

/** Picking what the new board starts with. */
export function NewBoard() {
  const client = useQueryClient()
  const toast = useToast()
  const [, go] = useLocation()
  const menu = useMenu()
  const chooser = useRef<HTMLInputElement>(null)
  const opened = (data: BoardData) => {
    client.setQueryData(['board', data.board.id], data)
    client.setQueryData<BoardSummary[]>(['boards'], (list) => list && [...list, summarize(data)])
    // Going back from the new board leads home, not to this screen.
    go(`/b/${data.board.id}`, { replace: true })
  }
  const bring = useMutation({
    // Null when the person picked nothing.
    mutationFn: async (read: () => Promise<string | null>) => {
      const text = await read()
      if (text === null) return null
      readBoardFile(text)
      return api.importBoard(text)
    },
    onSuccess: (data) => data && opened(data),
    // Electron puts its own words before an error from the other side.
    onError: (error) => toast({ text: `The board was not imported. ${error.message.replace(/^Error invoking remote method '[^']*': (Error: )?/, '')}` }),
  })
  const create = useMutation({
    mutationFn: (template: string) => api.createBoard({ id: crypto.randomUUID(), template }),
    onSuccess: opened,
    onError: () => toast({ text: 'The board was not created. Check your connection and try again.' }),
  })
  return (
    <main className="flex max-w-[640px] flex-col gap-5 px-10 pt-8 pb-14 max-md:gap-4 max-md:px-5 max-md:pt-[max(1.25rem,env(safe-area-inset-top))] max-md:text-base">
      <div className="flex items-center gap-1">
        <Link href="/" aria-label="Home" className="-ms-2.5 grid size-11 place-items-center">
          <Back size={22} />
        </Link>
        <h1 className="text-[34px] leading-tight font-bold tracking-tight max-md:text-[28px]">New board</h1>
      </div>
      {ai && (
        <form
          className="glass flex flex-col gap-3 p-4"
          onSubmit={(e) => {
            e.preventDefault()
            const prompt = new FormData(e.currentTarget).get('prompt')
            go('/build/new', { state: { prompt } })
          }}
        >
          <label htmlFor="prompt" className="text-[19px] font-semibold">
            Describe your app
          </label>
          <p className="text-soft">Write what you need. You see it right away and can change it as you talk.</p>
          <div className="flex gap-2">
            <input id="prompt" name="prompt" dir="auto" maxLength={6000} placeholder="A shopping list where I set priorities" className="h-12 min-w-0 flex-1 rounded-full bg-ink/8 px-4" />
            <button type="submit" className="h-12 flex-none rounded-full bg-accent px-5 font-semibold text-on-accent">
              Start
            </button>
          </div>
        </form>
      )}
      {ai && <p className="text-soft">Or start from</p>}
      <div className="flex flex-col gap-3">
        {templates.map((t) => (
          <button key={t.id} type="button" disabled={create.isPending} onClick={() => create.mutate(t.id)} className="flex items-center gap-4 glass p-4">
            <Picture rows={t.picture} />
            <span className="flex flex-col gap-1">
              <span className="font-semibold">{t.name}</span>
              <span className="text-sm text-soft">{t.hint}</span>
            </span>
          </button>
        ))}
      </div>
      <input
        ref={chooser}
        type="file"
        aria-label="Board file"
        accept=".json,application/json"
        hidden
        onChange={(e) => {
          const file = e.target.files?.[0]
          e.target.value = ''
          if (!file) return
          bring.mutate(async () => {
            if (file.size > BOARD_FILE_SIZE) throw new Error('This file is too big for a board.')
            return file.text()
          })
        }}
      />
      <button
        type="button"
        disabled={bring.isPending}
        // Android's own file picker already offers both.
        onClick={(e) => {
          if (!pickDriveFile) return chooser.current!.click()
          menu(() => [
            { label: 'From this device', run: () => chooser.current!.click() },
            { label: 'From Google Drive', run: () => bring.mutate(() => pickDriveFile!('application/json')) },
          ])(e)
        }}
        className="h-12 flex-none rounded-full border border-line px-5 font-semibold"
      >
        Import a board
      </button>
      {onAndroid && <p className="text-sm text-soft">From your phone or Google Drive.</p>}
      {bring.isPending && <p role="status">{pickDriveFile ? 'Waiting for the file. With Google Drive, pick it in your browser…' : 'Importing…'}</p>}
    </main>
  )
}
