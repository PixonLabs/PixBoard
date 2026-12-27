import { useDeferredValue, useEffect, useMemo, useState } from 'react'
import { useLocation } from 'wouter'
import { findColumnType, itemProgress } from '../../../blocks/columns/registry'
import { locked } from '../../../blocks/pages/send'
import { views } from '../../../blocks/views/registry'
import { anyApp } from '../../../shared/mini-app'
import type { BoardData } from '../../../shared/types'
import { ApiError } from '../../api'
import { useBoardMenu } from '../../app/board-menu'
import { markOpened } from '../../app/recent'
import { AddLine, EditableText } from '../../ui/fields'
import { ai } from '../../platform/ai'
import { AppBadge } from '../../ui/app-badge'
import { Back, Check, Columns, More, Plus, Search } from '../../ui/icons'
import { mayRead } from './allowed'
import { RatesNote } from '../../../blocks/columns/ui-registry'
import { AppView } from './app-view'
import { useMenu } from '../../ui/menu'
import { Popover, useIsPhone } from '../../ui/overlays'
import { progressText, Squares } from '../../ui/squares'
import { ColumnsPanel } from './columns-panel'
import { ItemPanel } from './item-panel'
import { useBoard, type AllBoardActions } from './use-board'
import { useRules } from './use-rules'

export function BoardPage({ id }: { id: string }) {
  const { query, actions } = useBoard(id)
  const found = Boolean(query.data)
  useEffect(() => {
    if (found) markOpened(id)
  }, [id, found])
  if (query.data) return <Board data={query.data} actions={actions} />
  if (query.isPending) return <p className="p-10 text-soft">Opening the board…</p>
  const missing = query.error instanceof ApiError && query.error.status === 404
  return (
    <div className="flex flex-col items-start gap-3 p-10 max-md:p-5">
      <p className="text-[17px]">{missing ? 'This board was deleted, or it belongs to someone else.' : 'The board did not load. Check your connection.'}</p>
      {!missing && (
        <button type="button" onClick={() => query.refetch()} className="h-11 rounded-md bg-ink px-4 font-semibold text-card">
          Load again
        </button>
      )}
    </div>
  )
}

function Board({ data, actions: plain }: { data: BoardData; actions: AllBoardActions }) {
  // Rules run only where pages do, in the installed apps.
  const apps = useMemo(
    () =>
      locked()
        ? data.apps.flatMap((a) => {
            const app = anyApp.safeParse(a.definition).data
            return app && app.format !== 1 && app.functions ? [{ id: a.id, app, mayRead: (url: string) => mayRead(a.id, url) }] : []
          })
        : [],
    [data.apps],
  )
  const { actions, dialog } = useRules(data, plain, apps, true)
  const isPhone = useIsPhone()
  const menu = useMenu()
  const boardMenu = useBoardMenu()
  const [, go] = useLocation()
  const [openItem, setOpenItem] = useState<string | null>(null)
  const [showColumns, setShowColumns] = useState(false)
  const [search, setSearch] = useState('')
  const wanted = useDeferredValue(search.trim().toLowerCase())

  const states = data.groups.flatMap((g) => data.items.filter((i) => i.groupId === g.id)).map((i) => itemProgress(data.columns, i))
  const items = wanted ? data.items.filter((i) => i.name.toLowerCase().includes(wanted)) : data.items
  // On a phone the list comes first.
  const choices = isPhone ? views.filter((v) => v.phoneName).sort((a, b) => Number(b.id === 'checklist') - Number(a.id === 'checklist')) : views
  // A wide view on a phone shows as the list, and the board remembers the wide one.
  const view = choices.find((v) => v.id === data.board.view) ?? choices.find((v) => v.id === 'checklist') ?? choices[0]!
  const app = data.apps.find((a) => `app:${a.id}` === data.board.view)
  // A page app fills the screen under the header.
  const paged = ((app?.definition as { format?: number } | undefined)?.format ?? 1) !== 1
  const [picking, setPicking] = useState<HTMLElement | null>(null)
  const missing = !app && view.needs && !data.columns.some((c) => c.type === view.needs!.type) ? view.needs : null
  const current = data.items.find((i) => i.id === openItem)

  const boardActions = () => boardMenu.menu(data.board)
  const name = (className: string) => (
    <h1 className="flex min-w-0 flex-1 items-center" onContextMenu={menu(boardActions)}>
      <EditableText data-menu aria-label="Board name" maxLength={200} value={data.board.name} onSave={(t) => t.trim() && actions.renameBoard(t.trim())} className={`h-11 min-w-0 flex-1 font-bold ${className}`} />
      <button type="button" onClick={menu(boardActions)} aria-label="Board menu" aria-haspopup="dialog" className="grid size-11 flex-none place-items-center text-soft">
        <More />
      </button>
    </h1>
  )
  const options = [...choices.map((v) => ({ id: v.id, name: isPhone ? v.phoneName! : v.name, on: !app && v === view })), ...data.apps.map((a) => ({ id: `app:${a.id}`, name: a.name, on: a === app }))]
  const tabs = options.map((o) => (
    <button
      key={o.id}
      type="button"
      aria-pressed={o.on}
      onClick={() => actions.setView(o.id)}
      className="max-w-48 truncate rounded-full font-medium aria-pressed:bg-ink aria-pressed:text-card max-md:h-11 max-md:flex-1 max-md:text-center md:h-9 md:px-3.5"
    >
      {o.name}
    </button>
  ))
  const appButton = ai && (
    <button type="button" aria-label="New mini app" title="New mini app" onClick={() => go(`/build/${data.board.id}`)} className="grid size-11 flex-none place-items-center">
      <AppBadge size={40} />
    </button>
  )
  // With apps, a phone has no room for tabs: one button opens the list.
  const switcher = data.apps.length ? (
    <>
      <button type="button" aria-label="View" aria-haspopup="dialog" onClick={(e) => setPicking(e.currentTarget)} className="glass flex h-12 min-w-0 flex-1 items-center justify-between px-5 font-medium">
        <span className="truncate">{options.find((o) => o.on)?.name}</span>
        <span aria-hidden>▾</span>
      </button>
      {picking && (
        <Popover anchor={picking} onClose={() => setPicking(null)}>
          {options.map((o) => (
            <button
              key={o.id}
              type="button"
              aria-pressed={o.on}
              onClick={() => {
                actions.setView(o.id)
                setPicking(null)
              }}
              className="flex h-11 flex-none items-center gap-2 rounded-[5px] bg-ground px-3 font-medium"
            >
              <span className="w-5">{o.on && <Check size={16} />}</span>
              <span className="truncate">{o.name}</span>
            </button>
          ))}
        </Popover>
      )}
    </>
  ) : (
    <div className="glass flex flex-1 gap-1 p-1">{tabs}</div>
  )
  const content = app ? (
    <AppView key={app.id} saved={app} data={data} actions={actions} onOpen={(id) => (setShowColumns(false), setOpenItem(id))} />
  ) : missing ? (
    <div className="flex max-w-md flex-col items-start gap-3">
      <p className="text-[17px]">{missing.why}</p>
      <button type="button" onClick={() => actions.addColumn(missing.type)} className="h-11 rounded-md bg-ink px-4 font-semibold text-card">
        Add a {findColumnType(missing.type)?.name} column
      </button>
    </div>
  ) : wanted && !items.length ? (
    <p className="text-[17px] text-soft">Nothing on this board matches your search.</p>
  ) : (
    <>
      <view.Component data={data} items={items} searching={Boolean(wanted)} actions={actions} onOpen={(id) => (setShowColumns(false), setOpenItem(id))} />
      {!wanted && view.id !== 'kanban' && (
        <div className="flex max-w-xs items-center gap-2 text-soft">
          <Plus />
          <AddLine label="Add a group" placeholder="Add a group" className="h-11" onAdd={actions.addGroup} />
        </div>
      )}
    </>
  )
  const panels = (
    <>
      {dialog}
      {current && <ItemPanel key={current.id} data={data} item={current} actions={actions} onClose={() => setOpenItem(null)} onOpen={setOpenItem} />}
      {showColumns && <ColumnsPanel data={data} actions={actions} onClose={() => setShowColumns(false)} onRemoveBoard={() => void boardMenu.remove(data.board)} />}
    </>
  )
  const openColumns = () => (setOpenItem(null), setShowColumns(true))

  if (isPhone) {
    return (
      <div className="flex h-[var(--screen)] flex-col text-base">
        <header className="glass mx-2.5 mt-[max(0.625rem,env(safe-area-inset-top))] flex flex-none flex-col gap-2.5 px-5 pt-2 pb-3.5">
          <div className="-mx-2.5 flex items-center gap-1">
            <button type="button" onClick={() => go('/')} aria-label="Home" className="grid size-11 flex-none place-items-center">
              <Back size={22} />
            </button>
            {name('text-[23px]')}
            <button type="button" onClick={openColumns} aria-label="Columns" className="grid size-11 flex-none place-items-center">
              <Columns />
            </button>
          </div>
          {!app && <div className="flex items-center justify-between gap-3">
            <Squares states={states} size={20} max={36} />
            <span className="flex-none text-[15px]">{progressText(states)}</span>
          </div>}
        </header>
        <div className="mx-2.5 mt-2.5 mb-1.5 flex flex-none items-center gap-2">
          {switcher}
          {appButton}
        </div>
        <main className={`min-h-0 flex-1 overflow-auto px-2.5 pt-2.5 pb-6 ${paged ? 'flex flex-col' : ''}`}>{content}<RatesNote columns={data.columns} /></main>
        {!app && <AddBar data={data} onAdd={actions.addItem} />}
        {panels}
      </div>
    )
  }
  return (
    <main className={`flex flex-col gap-6 px-10 pt-8 ${paged ? 'h-[var(--screen)] pb-4' : 'pb-14'}`}>
      <div className="flex">{name('text-[34px] tracking-tight')}</div>
      {!app && <div className="flex flex-wrap items-center gap-4">
        <Squares states={states} size={28} />
        <span className="text-soft">{progressText(states)}</span>
      </div>}
      <div className="flex flex-wrap items-center gap-3">
        <div role="group" aria-label="View" className="glass flex gap-1 p-1">
          {tabs}
        </div>
        {appButton}
        {!app && <label className="glass flex h-11 items-center gap-2 px-4 text-soft">
          <Search />
          <input type="search" dir="auto" aria-label="Search this board" placeholder="Search" value={search} onChange={(e) => setSearch(e.target.value)} className="h-9 w-44 rounded bg-transparent text-ink" />
        </label>}
        <button type="button" onClick={openColumns} className="ms-auto flex h-11 items-center gap-2 rounded-full bg-accent px-4 font-semibold text-on-accent">
          <Columns />
          Columns
        </button>
      </div>
      {content}
      <RatesNote columns={data.columns} />
      {panels}
    </main>
  )
}

/** Adding an item with your thumb: pick the group, type, press plus. */
function AddBar({ data, onAdd }: { data: BoardData; onAdd(groupId: string, name: string): void }) {
  const [chosen, setChosen] = useState<string | null>(null)
  const [anchor, setAnchor] = useState<HTMLElement | null>(null)
  const [text, setText] = useState('')
  const group = data.groups.find((g) => g.id === chosen) ?? data.groups[0]
  if (!group) return null
  return (
    <form
      className="glass mx-2.5 mb-[max(0.625rem,env(safe-area-inset-bottom))] flex flex-none flex-col px-3 pt-1 pb-3"
      onSubmit={(e) => {
        e.preventDefault()
        if (text.trim()) onAdd(group.id, text.trim())
        setText('')
      }}
    >
      {data.groups.length > 1 && (
        <button type="button" onClick={(e) => setAnchor(e.currentTarget)} aria-haspopup="dialog" className="h-11 max-w-full truncate self-start px-1 text-sm text-soft">
          Add to <span className="font-semibold text-ink underline">{group.name}</span>
        </button>
      )}
      {anchor && (
        <Popover anchor={anchor} onClose={() => setAnchor(null)}>
          {data.groups.map((g) => (
            <button
              key={g.id}
              type="button"
              onClick={() => {
                setChosen(g.id)
                setAnchor(null)
              }}
              className="h-11 flex-none truncate rounded-[5px] bg-ground px-3 font-medium"
            >
              {g.name}
            </button>
          ))}
        </Popover>
      )}
      <div className={`flex gap-2 ${data.groups.length > 1 ? '' : 'pt-2'}`}>
        <input dir="auto" enterKeyHint="done" maxLength={200} aria-label="New item" placeholder="New item" value={text} onChange={(e) => setText(e.target.value)} className="h-12 min-w-0 flex-1 rounded-full bg-ink/8 px-4" />
        <button type="submit" aria-label="Add item" className="grid size-12 flex-none place-items-center rounded-full bg-accent text-on-accent">
          <Plus />
        </button>
      </div>
    </form>
  )
}

