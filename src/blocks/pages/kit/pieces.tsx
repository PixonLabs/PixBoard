// The parts of src/blocks/parts as a page uses them: by the names of its columns, on its own list of items.
import { useEffect, type ButtonHTMLAttributes, type HTMLAttributes, type ReactNode } from 'react'
import type { Measure, Part, PartOf } from '../../../shared/mini-app'
import { convert as exchange } from '../../../shared/rates'
import type { Column } from '../../../shared/types'
import { Panel } from '../../../web/ui/overlays'
import { Converter as CurrencyConverter } from '../../columns/ui-registry'
import { cellText, currencies as codes, type MoneySettings } from '../../columns/registry'
import { Add, BigNumber, Progress as ProgressPart, Search as SearchPart, Switcher, Table as TablePart } from '../../parts/basic'
import { Calendar as CalendarPart } from '../../parts/calendar'
import { Chart as ChartPart } from '../../parts/chart'
import type { Screen } from '../../parts/contract'
import { adding, day as dayOf, partItems, plain } from '../../parts/data'
import { Cards as CardsPart, List as ListPart } from '../../parts/lanes'
import { Filters as FiltersPart, ShowHide as ShowHidePart } from '../../parts/narrowing'
import { actions, columnId, data, filterable, open, pageData, screen, screenType, toColumns, typed, type View } from './board'

interface Common {
  /** The page's own items to show. Left out: what the view left, or all of them. */
  items?: { id: string }[]
  view?: View
  /** The id of a type of the level column. */
  only?: string
}

const nothing = () => {}

/** The page's own list is left as it is. Anything else shows the screen's one type. */
function useOnly<T extends Common>(props: T): T {
  const own = screenType(data.use())
  return { ...props, only: props.only ?? (props.items ? undefined : own?.type) }
}

/** What a part gets from the app around it, here from the page. */
function useScreen({ items, view, only }: Common, nested?: boolean, target?: Part): Screen {
  const now = data.use()
  const all = now.items
  const given = items ?? view?.items
  const ids = given && new Set(given.map((i) => i.id))
  // The page's own order stays.
  const byId = new Map(all.map((i) => [i.id, i]))
  const base = ids ? [...ids].flatMap((id) => byId.get(id) ?? []) : all
  return {
    data: pageData(now).board,
    items: partItems({ only, children: nested }, now.columns, all, base),
    actions: adding(actions, now.columns, all, view?.filters ?? {}),
    onOpen: open,
    onScreen: screen,
    query: view?.query ?? '',
    setQuery: view?.setQuery ?? nothing,
    groupBy: view?.groupBy ?? {},
    setGroupBy: view?.setGroupBy ?? nothing,
    filters: view?.filters ?? {},
    setFilters: view?.setFilters ?? nothing,
    hidden: view?.hidden ?? {},
    setHidden: view?.setHidden ?? nothing,
    part: () => target,
  }
}

const maybe = (key: string | undefined) => (key === undefined ? undefined : columnId(key))

type Lanes = Common & { id?: string; fields?: string[]; drag?: boolean; nested?: boolean }

export function Cards({ id = 'cards', groupBy, fields = [], drag, nested, total, ...given }: Lanes & { groupBy: string; total?: { measure: Measure; column?: string } }) {
  const props = useOnly(given)
  const spec: PartOf<'cards'> = { id, type: 'cards', groupBy: columnId(groupBy), fields: fields.map(columnId), drag, children: nested, only: props.only, total: total && { measure: total.measure, column: maybe(total.column) } }
  return <CardsPart {...useScreen(props, nested)} spec={spec} />
}

export function List({ id = 'list', groupBy, fields = [], drag, nested, ...given }: Lanes & { groupBy?: string }) {
  const props = useOnly(given)
  const spec: PartOf<'list'> = { id, type: 'list', groupBy: maybe(groupBy), fields: fields.map(columnId), drag, children: nested, only: props.only }
  return <ListPart {...useScreen(props, nested)} spec={spec} />
}

export function Table({ columns, ...given }: Common & { columns: string[] }) {
  const props = useOnly(given)
  return <TablePart {...useScreen(props)} spec={{ id: 'table', type: 'table', columns: columns.map(columnId) }} />
}

export function Calendar({ date, colorBy, ...given }: Common & { date: string; colorBy?: string }) {
  const props = useOnly(given)
  return <CalendarPart {...useScreen(props)} spec={{ id: 'calendar', type: 'calendar', date: columnId(date), colorBy: maybe(colorBy), only: props.only }} />
}

type Counted = Common & { measure?: Measure; column?: string; times?: string }

export function Chart({ kind = 'bar', groupBy, measure = 'count', column, times, ...given }: Counted & { kind?: 'bar' | 'line' | 'ring'; groupBy: string }) {
  const props = useOnly(given)
  return <ChartPart {...useScreen(props)} spec={{ id: 'chart', type: 'chart', kind, groupBy: columnId(groupBy), measure, column: maybe(column), times: maybe(times), only: props.only }} />
}

export function Stat({ label, measure = 'count', column, times, ...given }: Counted & { label: string }) {
  const props = useOnly(given)
  return <BigNumber {...useScreen(props)} spec={{ id: 'stat', type: 'number', label, measure, column: maybe(column), times: maybe(times), only: props.only }} />
}

export function Progress(given: Common) {
  const props = useOnly(given)
  return <ProgressPart {...useScreen(props)} spec={{ id: 'progress', type: 'progress', only: props.only }} />
}

export function AddItem({ label, values }: { label?: string; values?: Record<string, unknown> }) {
  const set = values && (Object.fromEntries(Object.entries(toColumns(values)).filter(([, v]) => v !== null)) as PartOf<'add'>['values'])
  return <Add {...useScreen({})} spec={{ id: 'add', type: 'add', label, values: typed(set ?? {}) as typeof set }} />
}

export function Search({ view }: { view: View }) {
  return <SearchPart {...useScreen({ view })} spec={{ id: 'search', type: 'search' }} />
}

export function Filters({ view, columns }: { view: View; columns: string[] }) {
  // A screen of one type has nothing to choose between.
  const own = screenType(data.use())
  const ids = columns.map(columnId).filter((id) => id !== own?.column)
  const list = ids.join()
  useEffect(() => {
    const own = list.split(',').filter(Boolean)
    filterable.set([...filterable.get(), own])
    return () => filterable.set(filterable.get().filter((l) => l !== own))
  }, [list])
  return !ids.length ? null : <FiltersPart {...useScreen({ view })} spec={{ id: 'filters', type: 'filters', columns: ids }} />
}

/** `for` is the id of a Cards or List on the page. */
export function ShowHide({ view, for: target = 'cards', groupBy, fields = [], only, currency, colors }: { view: View; for?: string; groupBy?: string; fields?: string[]; only?: string; currency?: string; colors?: string[] }) {
  const { columns } = data.use()
  const column = (key: string) => columns.find((c) => c.id === columnId(key))
  const money = currency === undefined ? undefined : column(currency)
  const part: Part = { id: target, type: 'list', groupBy: maybe(groupBy), fields: fields.map(columnId), only }
  return (
    <ShowHidePart
      {...useScreen({ view }, false, part)}
      spec={{ id: 'show-hide', type: 'show-hide', for: target }}
      money={money?.type === 'money' ? money : undefined}
      colored={colors?.flatMap((key) => column(key) ?? [])}
    />
  )
}

export function GroupBy({ view, for: target = 'cards', choices, now }: { view: View; for?: string; choices: string[]; now?: string }) {
  const part: Part = { id: target, type: 'list', groupBy: maybe(now) }
  const shown = useScreen({ view }, false, part)
  const own = screenType(data.use())
  const ids = choices.map(columnId).filter((id) => id !== own?.column)
  // One choice is no choice: its button only reads like a second filter.
  return ids.length < 2 ? null : <Switcher {...shown} spec={{ id: 'group-by', type: 'switcher', for: target, choices: ids }} />
}

export function Button({ quiet, className = '', ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { quiet?: boolean }) {
  return <button type="button" {...props} className={`flex h-11 flex-none items-center justify-center gap-2 rounded-full px-5 font-semibold ${quiet ? 'border border-line' : 'bg-accent text-on-accent'} ${className}`} />
}

export function Pane({ className = '', ...props }: HTMLAttributes<HTMLDivElement>) {
  return <div {...props} className={`glass p-4 ${className}`} />
}

export function Dialog({ label, head, onClose, children }: { label: string; head?: ReactNode; onClose(): void; children: ReactNode }) {
  return (
    <Panel label={label} onClose={onClose} head={head ?? <h2 className="text-xl font-semibold">{label}</h2>}>
      {children}
    </Panel>
  )
}

/** An amount of money, or a plain number, as text. */
export function money(value: { amount: number; currency: string } | number | null | undefined): string {
  if (value === null || value === undefined) return ''
  return typeof value === 'number' ? plain(value) : cellText({ type: 'money', settings: {} } as Column, value)
}

/** An amount in another currency, or null when empty or there is no rate. */
export function convert(value: { amount: number; currency: string } | null | undefined, to: string): number | null {
  const custom = data.get().columns.map((c) => (c.settings as { custom?: Record<string, number> }).custom).find(Boolean)
  return value ? exchange(value.amount, value.currency, to, custom) : null
}
/** The currency picker with live or typed rates, for one money column. */
export function Converter({ column }: { column: string }) {
  const now = data.use()
  const id = columnId(column)
  const found = now.columns.find((c) => c.id === id)
  if (found?.type !== 'money') return null
  const used = now.items.flatMap((i) => (i.values[id] as { currency?: string } | undefined)?.currency ?? [])
  return <CurrencyConverter settings={found.settings as MoneySettings} used={[...new Set(used)]} onChange={(next) => actions.setSettings(id, next)} />
}

/** Every currency code, the likely ones first. */
export const currencies: string[] = codes()

/** A day as YYYY-MM-DD, some days from today. */
export const day = (offset = 0) => dayOf(new Date(), offset)
