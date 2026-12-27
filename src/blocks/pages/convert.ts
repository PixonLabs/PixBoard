// Turns a mini app made of our parts into React pages that look and work the same, without AI.
// An AI reads and edits the result, so it is written the way a person would write it.
import type { MiniApp, Part, ReactApp } from '../../shared/mini-app'
import type { Column } from '../../shared/types'
import { keysFor } from './keys'

/** A JavaScript string nothing can get out of. The compiler refuses `__tick` anywhere, so it is spelled around. */
const str = (value: unknown) =>
  JSON.stringify(value)
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029')
    .replace(/__tick/g, '_\\u005ftick')

/** Can stand in JSX as it is. */
const plain = (s: string) => /^[^"{}<>&\\\p{Cc}\u2028\u2029]*$/u.test(s) && !s.includes('__tick')
const text = (s: string) => (s && s === s.trim() && plain(s) ? s : `{${str(s)}}`)

function attr(name: string, value: string | string[] | boolean | undefined): string {
  if (value === undefined || value === false) return ''
  if (value === true) return ` ${name}`
  // Lists are column keys, which are plain identifiers.
  if (Array.isArray(value)) return value.length ? ` ${name}={[${value.map((v) => `'${v}'`).join(', ')}]}` : ''
  return plain(value) ? ` ${name}="${value}"` : ` ${name}={${str(value)}}`
}

const indent = (lines: string[], by: string) => lines.map((line) => by + line)
const list = (names: string[], last = 'and') => (names.length > 1 ? `${names.slice(0, -1).join(', ')} ${last} ${names.at(-1)}` : (names[0] ?? ''))

// Today's button opens the new item, but add() gives no id back, so this one asks for the name first.
const ADD_BUTTON = `function AddButton({ label, values }: { label: string; values?: Record<string, unknown> }) {
  const { add } = useBoard()
  const [name, setName] = useState<string>()
  // Not a form: the page's frame does not allow them.
  const save = () => {
    add(name?.trim() || 'New item', values)
    setName(undefined)
  }
  return (
    <>
      <Button className="h-12 self-start" onClick={() => setName('')}>
        <span aria-hidden className="text-xl leading-none">+</span>
        {label}
      </Button>
      {name !== undefined && (
        <Dialog label={label} onClose={() => setName(undefined)}>
          <input dir="auto" aria-label="Name" placeholder="Name" value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && save()} className="h-11 rounded-full bg-ink/8 px-4" />
          <Button onClick={save}>Add</Button>
        </Dialog>
      )}
    </>
  )
}
`

interface Made {
  jsx: string[]
  about: string
}

/** What one file turns out to need. */
interface Needs {
  view: boolean
  pieces: Set<string>
  board: Set<string>
}

export function toPages(app: MiniApp, columns: Column[]): { app: ReactApp; now: Record<string, string> } {
  const keys = keysFor(columns)
  const keyOf = new Map(Object.entries(keys).map(([key, id]) => [id, key]))
  const key = (id: string | undefined) => (id === undefined ? undefined : keyOf.get(id))
  const found = (ids: string[] = []) => ids.filter((id) => keyOf.has(id))
  const nameOf = (id: string) => columns.find((c) => c.id === id)!.name
  const names = (ids: string[], last?: string) => list(ids.map(nameOf), last)
  const partOf = (id: string) => app.parts.find((p) => p.id === id)
  const typeName = (id: string) => {
    const level = columns.find((c) => c.type === 'level')?.settings as { options?: { id: string; name: string }[] } | undefined
    return level?.options?.find((t) => t.id === id)?.name ?? id
  }

  /** One part as JSX and as a sentence. Nothing when a column it can't do without is gone. */
  function make(part: Part, needs: Needs): Made | undefined {
    const view = needs.view ? ' view={view}' : ''
    const piece = (name: string, props: string, about: string): Made => {
      needs.pieces.add(name)
      return { jsx: [`<${name}${props} />`], about }
    }
    const only = 'only' in part ? part.only : undefined
    const onlyProp = attr('only', only)
    const onlyAbout = only ? ` Only items of type ${typeName(only)}.` : ''
    const measured = (m: { measure: string; column?: string; times?: string }) =>
      m.measure === 'count' || !m.column ? 'the number of items' : `the ${m.measure} of ${nameOf(m.column)}${key(m.times) ? ` times ${nameOf(m.times!)}` : ''}`
    const measureProps = (m: { measure: string; column?: string; times?: string }) => attr('measure', m.measure) + attr('column', key(m.column)) + attr('times', key(m.times))

    switch (part.type) {
      case 'cards':
      case 'list': {
        if (part.groupBy && !key(part.groupBy)) return
        const fields = found(part.fields)
        const total = part.type === 'cards' && part.total?.measure !== 'count' && key(part.total?.column) ? part.total : undefined
        const by = part.groupBy ? nameOf(part.groupBy) : ''
        const start = part.type === 'cards' ? `Cards in lanes by ${by}` : `A list of the items${by && ` grouped by ${by}`}`
        return piece(
          part.type === 'cards' ? 'Cards' : 'List',
          // The id is what GroupBy and ShowHide point at.
          (needs.view ? attr('id', part.id) : '') +
            attr('groupBy', key(part.groupBy)) +
            attr('fields', fields.map((id) => key(id)!)) +
            attr('drag', part.drag) +
            attr('nested', part.children) +
            (total ? ` total={{ measure: '${total.measure}', column: '${key(total.column)}' }}` : '') +
            onlyProp +
            view,
          `${start}${fields.length ? `, showing ${names(fields)}` : ''}.${part.drag && by ? ' Items can be dragged between lanes.' : ''}${total ? ` Each lane shows ${measured(total)}.` : ''}${part.children ? ' Each item shows what is inside it.' : ''}${onlyAbout}`,
        )
      }
      case 'table': {
        const shown = found(part.columns)
        return piece('Table', ` columns={[${shown.map((id) => `'${key(id)}'`).join(', ')}]}${onlyProp}${view}`, `A table of the items${shown.length ? ` with ${names(shown)}` : ''}.${onlyAbout}`)
      }
      case 'number':
        if (part.column && !key(part.column)) return
        return piece('Stat', attr('label', part.label) + measureProps(part) + onlyProp + view, `A big number labelled "${part.label}": ${measured(part)}.${onlyAbout}`)
      case 'progress':
        return piece('Progress', onlyProp + view, `Squares that show how many items are done.${onlyAbout}`)
      case 'text': {
        const note = part.style === 'note'
        const tag = note ? 'p' : 'h2'
        return { jsx: [`<${tag} dir="auto" className="${note ? 'text-soft' : 'text-[22px] font-bold'}">${text(part.text)}</${tag}>`], about: `A ${note ? 'note' : 'heading'} that says "${part.text}".` }
      }
      case 'calendar': {
        if (!key(part.date)) return
        const color = key(part.colorBy)
        return piece(
          'Calendar',
          attr('date', key(part.date)) + attr('colorBy', color) + onlyProp + view,
          `A month calendar by ${nameOf(part.date)}${color ? `, colored by ${nameOf(part.colorBy!)}` : ''}, with the chosen day's items under it.${onlyAbout}`,
        )
      }
      case 'chart':
        if (!key(part.groupBy) || (part.column && !key(part.column))) return
        return piece('Chart', attr('kind', part.kind) + attr('groupBy', key(part.groupBy)) + measureProps(part) + onlyProp + view, `A ${part.kind} chart by ${nameOf(part.groupBy)} of ${measured(part)}.${onlyAbout}`)
      case 'filters': {
        const shown = found(part.columns)
        if (!shown.length) return
        return piece('Filters', ` view={view}${attr('columns', shown.map((id) => key(id)!))}`, `A filters button for ${names(shown)}.`)
      }
      case 'search':
        return piece('Search', ' view={view}', 'A search field that narrows the items on this screen.')
      case 'show-hide':
      case 'switcher': {
        const target = partOf(part.for)
        if (!target || (target.type !== 'cards' && target.type !== 'list') || !make(target, { view: false, pieces: new Set(), board: new Set() })) return
        const what = target.type === 'cards' ? 'cards' : 'list'
        if (part.type === 'show-hide')
          return piece(
            'ShowHide',
            ` view={view}${attr('for', part.for)}${attr('groupBy', key(target.groupBy))}${attr('fields', found(target.fields).map((id) => key(id)!))}${attr('only', target.only)}`,
            `A button that shows and hides lanes and fields of the ${what}.`,
          )
        const choices = found(part.choices)
        if (!choices.length) return
        return piece('GroupBy', ` view={view}${attr('for', part.for)}${attr('choices', choices.map((id) => key(id)!))}${attr('now', key(target.groupBy))}`, `Buttons that group the ${what} by ${names(choices, 'or')}.`)
      }
      case 'add': {
        const values = preset(part.values)
        return piece('AddItem', attr('label', part.label) + (values && ` values={${values}}`), `A line that adds an item${part.label ? `, labelled "${part.label}"` : ''}.`)
      }
      case 'button':
        return button(part.label, part.action, needs)
      case 'row': {
        const made = part.parts.flatMap((id) => (partOf(id) && make(partOf(id)!, needs)) || [])
        if (!made.length) return
        return {
          jsx: ['<div className="flex flex-wrap items-stretch gap-3">', ...indent(made.flatMap((m) => m.jsx), '  '), '</div>'],
          about: `Side by side, stacking on a phone: ${made.map((m) => m.about).join(' ')}`,
        }
      }
      case 'html':
        return
    }
  }

  /** Values by the names the page uses, as an object literal, or ''. */
  function preset(values: Record<string, unknown> = {}) {
    const entries = Object.entries(values).flatMap(([id, value]) => (key(id) ? [`${key(id)}: ${str(value)}`] : []))
    return entries.length ? `{ ${entries.join(', ')} }` : ''
  }

  function button(label: string, action: Extract<Part, { type: 'button' }>['action'], needs: Needs): Made | undefined {
    const plainButton = (onClick: string, does: string): Made => {
      needs.pieces.add('Button')
      return { jsx: [`<Button className="h-12 self-start" onClick={${onClick}}>`, `  ${text(label)}`, '</Button>'], about: `A button "${label}" that ${does}.` }
    }
    switch (action.do) {
      case 'add': {
        for (const name of ['AddButton', 'Button', 'Dialog']) needs.pieces.add(name)
        const values = preset(action.values)
        const set = found(Object.keys(action.values ?? {}))
        return { jsx: [`<AddButton${attr('label', label)}${values && ` values={${values}}`} />`], about: `A button "${label}" that adds an item${set.length ? ` with ${names(set)} already set` : ''}.` }
      }
      case 'screen': {
        needs.board.add('screen')
        const target = app.screens.find((s) => s.id === action.screen)
        return plainButton(`() => screen(${str(action.screen)})`, `opens the screen "${target?.name ?? action.screen}"`)
      }
      case 'trash':
        needs.board.add('openTrash')
        return plainButton('openTrash', 'opens the trash')
      case 'trashAll': {
        const column = columns.find((c) => c.id === action.column)
        if (!column) return
        needs.board.add('items').add('remove')
        const cell = `i.${key(column.id)}${column.type === 'tag' ? '?.id' : ''}`
        const option = (column.settings as { options?: { id: string; name: string }[] }).options?.find((o) => o.id === action.value)
        return plainButton(`() => remove(items.filter((i) => ${cell} === ${str(action.value)}).map((i) => i.id))`, `moves every item whose ${column.name} is ${option?.name ?? action.value} to the trash`)
      }
    }
  }

  const now: Record<string, string> = {}
  const screens = app.screens.map((screen) => {
    const parts = screen.parts.flatMap((id) => partOf(id) ?? [])
    const all = parts.flatMap((p) => (p.type === 'row' ? p.parts.flatMap((id) => partOf(id) ?? []) : p))
    const needs: Needs = { view: false, pieces: new Set(), board: new Set() }
    // As today, search and the other view parts reach every part of their screen.
    needs.view = all.some((p) => ['search', 'filters', 'show-hide', 'switcher'].includes(p.type) && make(p, { view: true, pieces: new Set(), board: new Set() }))
    const made = parts.flatMap((p) => make(p, needs) ?? [])

    const addButton = needs.pieces.delete('AddButton')
    const imports = [...(needs.board.size || addButton ? ['useBoard'] : []), ...(needs.view ? ['useView'] : []), ...needs.pieces]
    const hooks = [...(needs.view ? ['  const view = useView()'] : []), ...(needs.board.size ? [`  const { ${[...needs.board].join(', ')} } = useBoard()`] : [])]
    // "Page" keeps the name apart from the pieces' names.
    const component = `${(screen.name.match(/[A-Za-z0-9]+/g) ?? []).map((w) => w[0]!.toUpperCase() + w.slice(1)).join('').replace(/^\d+/, '')}Page`
    const code = [
      ...(addButton ? ["import { useState } from 'react'"] : []),
      ...(imports.length ? [`import { ${imports.join(', ')} } from 'pixboard'`] : []),
      '',
      ...(addButton ? [ADD_BUTTON] : []),
      `export default function ${component}() {`,
      ...hooks,
      '  return (',
      '    <div className="flex min-w-0 flex-col gap-4">',
      ...indent(made.flatMap((m) => m.jsx), '      '),
      '    </div>',
      '  )',
      '}',
      '',
    ]
      .join('\n')
      .trimStart()

    // A page the AI wrote as HTML can't be turned by hand: the AI rebuilds it from this.
    const old = all.filter((p) => p.type === 'html')
    const about = [...old.map((p) => p.about), ...made.map((m) => m.about)].join(' ') || `The screen "${screen.name}" is empty.`
    const html = old.flatMap((p) => p.code ?? []).join('\n')
    if (html) now[screen.id] = `${code}\n/* The old page, in HTML. Rebuild what it does.\n${html.replace(/\*\//g, '*\\/')}\n*/\n`
    // Never half a surrogate pair at the cut.
    return { id: screen.id, name: screen.name, about: about.slice(0, 1500).replace(/[\ud800-\udbff]$/, '').trim(), ...(!old.length && { code }) }
  })
  return { app: { format: 2, name: app.name, keys, screens }, now }
}
