import { useQueryClient } from '@tanstack/react-query'
import { useLocation, useRoute } from 'wouter'
import type { BoardData, BoardSummary } from '../../shared/types'
import { writeBoardFile } from '../../shared/board-file'
import { api } from '../api'
import { onAndroid, saveText } from '../platform/export-file'
import { saveDriveFile } from '../platform/google'
import type { MenuAction } from '../ui/menu'
import { useToast } from '../ui/overlays'

/** Renaming and deleting a board, from anywhere it shows. */
export function useBoardMenu() {
  const client = useQueryClient()
  const toast = useToast()
  const [, go] = useLocation()
  const [, open] = useRoute('/b/:id')
  const listAgain = () => client.invalidateQueries({ queryKey: ['boards'] })

  const rename = async (id: string, name: string) => {
    client.setQueryData<BoardSummary[]>(['boards'], (list) => list?.map((b) => (b.id === id ? { ...b, name } : b)))
    client.setQueryData<BoardData>(['board', id], (d) => d && { ...d, board: { ...d.board, name } })
    try {
      await api.updateBoard(id, { name })
    } catch {
      toast({ text: 'The board was not renamed. Check your connection and try again.' })
      void client.invalidateQueries({ queryKey: ['board', id] })
      void listAgain()
    }
  }

  const remove = async ({ id, name }: { id: string; name: string }) => {
    try {
      await api.updateBoard(id, { removed: true })
    } catch {
      return toast({ text: 'The board was not deleted. Check your connection and try again.' })
    }
    if (open?.id === id) go('/')
    void listAgain()
    client.removeQueries({ queryKey: ['board', id] })
    toast({
      text: `${name} deleted`,
      undo: () => void api.updateBoard(id, { removed: false }).then(listAgain, () => toast({ text: 'The board was not brought back. Check your connection and try again.' })),
    })
  }

  const exportBoard = async ({ id, name }: { id: string; name: string }, toDrive = false) => {
    try {
      const data = await api.board(id)
      // Characters that no file name may hold.
      const file = `${name.replace(/[\\/:*?"<>|\x00-\x1f]+/g, ' ').trim() || 'board'}.pixboard.json`
      if (toDrive) {
        toast({ text: 'Allow access in your browser to save to Google Drive.' })
        await saveDriveFile!(file, writeBoardFile(data), 'application/json')
        return toast({ text: `${name} saved to Google Drive` })
      }
      if (!(await saveText(file, writeBoardFile(data), 'application/json'))) return
      // Linux and Windows don't say whether the person saved or cancelled.
      if (onAndroid) toast({ text: `${name} saved` })
    } catch (failed) {
      // Electron puts its own words before an error from the other side.
      const why = (failed as Error).message.replace(/^Error invoking remote method '[^']*': (Error: )?/, '')
      toast({ text: `The board was not exported. ${why}` })
    }
  }

  const menu = (board: { id: string; name: string }): MenuAction[] => [
    { label: 'Rename', rename: { value: board.name, save: (name) => void rename(board.id, name) } },
    saveDriveFile
      ? {
          label: 'Export board',
          choices: [
            { label: 'To this device', run: () => void exportBoard(board) },
            { label: 'To Google Drive', run: () => void exportBoard(board, true) },
          ],
        }
      : // Android's own "save as" screen offers both.
        { label: 'Export board', run: () => void exportBoard(board) },
    { label: 'Delete board', sure: 'Press again to delete', run: () => void remove(board) },
  ]
  return { menu, remove }
}
