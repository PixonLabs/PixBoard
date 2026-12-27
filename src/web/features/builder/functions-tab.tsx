// What the app works out by itself, in words a person can check: each function with its examples, and the addresses it reads.
import { useState } from 'react'
import { cellText } from '../../../blocks/columns/registry'
import { formatMoney, localCurrency } from '../../../blocks/columns/money/logic'
import { columnOf, usesRates } from '../../../blocks/pages/functions'
import type { Doubt, Example } from '../../../blocks/pages/try-functions'
import type { AppFunction, ReactApp } from '../../../shared/mini-app'
import type { Column } from '../../../shared/types'
import { Check } from '../../ui/icons'
import { Panel } from '../../ui/overlays'
import { every } from '../board/allowed'
import { Address } from '../board/use-rules'

type Values = Record<string, unknown>

/** The question about one example, in words. */
export interface Asked {
  title: string
  input: string
  expected: string
  got: string
}

const listed = (words: string[]) => words.join(', ')

function words(app: ReactApp, columns: Column[]) {
  const column = (key: string) => columns.find((c) => c.id === app.keys[key])
  const named = (key: string) => (key === 'name' ? 'Name' : (column(key)?.name ?? key))
  const value = (c: Column | undefined, v: unknown): string => {
    if (v === null || v === undefined || v === '') return 'Empty'
    if (typeof v === 'boolean') return v ? 'Yes' : 'No'
    // Money from an example may come without its currency: it is shown in the board's.
    if (c?.type === 'money' && typeof v === 'number') {
      const own = columns.find((x) => x.type === 'money')?.settings as { currency?: string } | undefined
      return formatMoney(v, own?.currency ?? localCurrency())
    }
    // A level says its type.
    if (c?.type === 'level') return String((c.settings as { options?: { id: string; name: string }[] }).options?.find((o) => o.id === (v as { type: string }).type)?.name ?? '')
    if (!c) return String(v)
    return cellText(c, v) || 'Empty'
  }
  const cells = (values: Values) => Object.entries(values).flatMap(([key, v]) => (key === 'name' ? [] : [`${named(key)} ${value(column(key), v)}`]))
  const worked = (f: AppFunction) => f.kind === 'value' || f.kind === 'total'
  const item = (values: Values) => listed(cells(values)) || 'Nothing filled in'
  return {
    item,
    named,
    input(f: AppFunction, e: Example): string {
      if (e.items.length > 1) return `${e.items.length} items`
      const [first] = e.items as [Values]
      const was = e.was && Object.entries(e.was).map(([key, v]) => `${named(key)} ${value(column(key), v)} to ${value(column(key), first[key])}`)
      const rest = was ? cells(Object.fromEntries(Object.entries(first).filter(([key]) => !Object.hasOwn(e.was!, key)))) : cells(first)
      const all = listed([...(was ?? []), ...rest]) || 'Nothing filled in'
      return worked(f) ? all : `${first.name}: ${all}`
    },
    result(f: AppFunction, gives: unknown): string {
      if (worked(f)) return value(columnOf(f), gives)
      const items = Object.entries((gives ?? {}) as Record<string, Values | null>)
      return items.map(([name, v]) => `${name}: ${v ? listed(Object.entries(v).map(([key, x]) => `${named(key)} ${value(column(key), x)}`)) || 'No change' : 'removed'}`).join('. ') || 'No change'
    },
  }
}

function when(f: AppFunction, named: (key: string) => string): string {
  if (f.kind === 'value') return 'For each item'
  if (f.kind === 'total') return 'For the whole board'
  if (f.kind === 'action') return 'When you tap its button'
  const changed = (f.on ?? []).filter((w) => w !== 'add').map(named)
  return `By itself, when ${[...(f.on?.includes('add') ? ['an item is added'] : []), ...(changed.length ? [`${changed.join(' or ')} changes`] : [])].join(' or ')}`
}

function changes(f: AppFunction, named: (key: string) => string): string {
  const set = (f.changes ?? []).filter((w) => w !== 'add' && w !== 'trash').map(named)
  return [set.length ? `Changes ${listed(set)}.` : '', f.changes?.includes('add') ? 'Adds items.' : '', f.changes?.includes('trash') ? 'Moves items to the trash.' : ''].filter(Boolean).join(' ')
}

const mark = (doubted: boolean) =>
  doubted ? (
    <span role="img" aria-label="To check" className="grid size-5 flex-none place-items-center rounded-full bg-doing text-[13px] font-bold text-on-doing">
      ?
    </span>
  ) : (
    // A check mark is not mirrored right to left.
    <span role="img" aria-label="Right" dir="ltr" className="flex-none text-done">
      <Check size={16} />
    </span>
  )

export function FunctionsTab({ app, columns, doubts, working, onSettle }: { app: ReactApp; columns: Column[]; doubts: Doubt[]; working: boolean; onSettle(doubt: Doubt, pick: 'example' | 'code' | 'neither', said: Asked): void }) {
  const [code, setCode] = useState(false)
  const say = words(app, columns)
  const list = app.functions!.list
  const choice = 'min-h-11 max-w-full rounded-3xl border border-line px-4 py-2 font-semibold wrap-anywhere disabled:opacity-40'
  return (
    <div className="flex flex-col gap-3">
      {doubts.map((d) => {
        const f = list.find((x) => x.name === d.name)
        const example = f?.examples[d.at]
        if (!f || !example) return null
        const input = example.items.length > 1 ? `${say.input(f, example)} (${example.items.map((i) => `${i.name}: ${say.item(i)}`).join('; ')})` : say.input(f, example)
        const said = { title: f.title, input, expected: say.result(f, example.gives), got: say.result(f, d.got) }
        return (
          <section key={`${d.name}:${d.at}`} aria-label="Which one is right?" className="glass flex flex-col items-start gap-2.5 p-4">
            <h2 className="flex items-center gap-2.5 text-[17px] font-bold">
              {mark(true)}
              Which one is right?
            </h2>
            <p dir="auto" className="wrap-anywhere">
              {f.title}, for: {input}
            </p>
            <div className="flex flex-wrap gap-2">
              <button type="button" disabled={working} className={choice} onClick={() => onSettle(d, 'example', said)}>
                {said.expected}
              </button>
              <button type="button" disabled={working} className={choice} onClick={() => onSettle(d, 'code', said)}>
                {said.got}
              </button>
              <button type="button" disabled={working} className={choice} onClick={() => onSettle(d, 'neither', said)}>
                Neither
              </button>
            </div>
          </section>
        )
      })}
      {list.map((f) => (
        <article key={f.name} aria-label={f.title} className="glass flex flex-col gap-2 p-4">
          <div className="flex items-start gap-2">
            <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2.5 gap-y-1">
              <h2 dir="auto" className="text-[17px] font-bold wrap-anywhere">
                {f.title}
              </h2>
              <p className="rounded-full bg-ink/8 px-2.5 py-0.5 text-[13px]">{when(f, say.named)}</p>
            </div>
            <button type="button" aria-label={`Code of ${f.title}`} aria-haspopup="dialog" onClick={() => setCode(true)} className="-my-2 h-11 flex-none px-1 text-sm text-soft underline">
              Code
            </button>
          </div>
          <p dir="auto" className="wrap-anywhere">
            {f.about} {changes(f, say.named)}
          </p>
          {f.examples.map((e, at) => {
            const doubt = doubts.find((d) => d.name === f.name && d.at === at)
            const result = say.result(f, e.gives) + (doubt ? ` or ${say.result(f, doubt.got)}` : '')
            return (
              <div key={at} className="flex flex-wrap items-start gap-x-2.5 gap-y-1 border-t border-line pt-2 text-sm">
                <span className="flex h-5 items-center">{mark(Boolean(doubt))}</span>
                {e.items.length > 1 ? (
                  <details className="min-w-0 flex-1 basis-32 text-soft">
                    <summary dir="auto" className="cursor-pointer">{say.input(f, e)}</summary>
                    <ul>
                      {e.items.map((i, n) => (
                        <li key={n} dir="auto" className="wrap-anywhere">
                          {String(i.name)}: {say.item(i)}
                        </li>
                      ))}
                    </ul>
                  </details>
                ) : (
                  <span dir="auto" className="min-w-0 flex-1 basis-32 text-soft wrap-anywhere">
                    {say.input(f, e)}
                  </span>
                )}
                <span dir="auto" className="ms-auto max-w-full text-end font-semibold wrap-anywhere">
                  {result}
                </span>
              </div>
            )
          })}
        </article>
      ))}
      {usesRates(app.functions!.code) && <p className="text-sm text-soft">The examples use made-up exchange rates: one US dollar is 2 of any other currency. The app uses the real ones.</p>}
      {app.sources && (
        <section aria-label="Addresses" className="glass flex flex-col gap-2 p-4">
          <h2 className="text-[17px] font-bold">Read from the internet</h2>
          {app.sources.map((s) => (
            <div key={s.as} className="flex flex-col gap-1 border-t border-line pt-2">
              <p dir="auto" className="wrap-anywhere">
                {s.about}, {every(s.every)}
              </p>
              <p className="rounded-xl bg-ink/8 px-3 py-2 text-sm">
                <Address url={s.url} />
              </p>
            </div>
          ))}
        </section>
      )}
      {code && (
        <Panel label="Code of the functions" onClose={() => setCode(false)} head={<h2 className="text-xl font-semibold">Code of the functions</h2>}>
          <pre dir="ltr" tabIndex={0} className="flex-none overflow-auto rounded-xl bg-ink/8 p-3 text-[13px]">
            {app.functions!.code}
          </pre>
        </Panel>
      )}
    </div>
  )
}
