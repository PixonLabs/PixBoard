// The board as TypeScript, for whoever writes a page. The shapes are the ones kit/board.ts reads.
import type { AppFunction } from '../../shared/mini-app'
import type { Column } from '../../shared/types'
import { converts } from '../columns/registry'

/** Column text as data: it can't close the mark around it, or end a line of code. */
const quoted = (text: string) => JSON.stringify(text).replaceAll('<', '\\u003c').replaceAll('\u2028', '\\u2028').replaceAll('\u2029', '\\u2029')

const SHAPES: Record<string, string> = {
  tag: 'Option | null',
  tags: 'Option[]',
  status: "'todo' | 'doing' | 'stuck' | 'done'",
  checkbox: 'boolean',
  level: '{ id: string; name: string; color: number; parent: string | null } | null',
  money: '{ amount: number; currency: string } | null',
  number: 'number | null',
  date: "string | null /* 'YYYY-MM-DD' */",
  link: 'string | null /* https address */',
  text: 'string | null',
}

export function boardTypes(columns: Column[], keys: Record<string, string>, functions: AppFunction[] = []): string {
  const named = Object.entries(keys).flatMap(([key, id]) => columns.filter((c) => c.id === id).map((column) => ({ key, column })))
  const fields = named.map(({ key, column }) => {
    const options = (column.settings as { options?: { id: string; name: string }[] }).options
    const list = options?.length ? `: options ${options.map((o) => `${quoted(o.id)} = ${quoted(o.name)}`).join(', ')}` : ''
    const total = converts(column) ? `: totals convert to ${(column.settings as { currency: string }).currency}` : ''
    return `  ${key}: ${SHAPES[column.type] ?? 'unknown'} // ${quoted(column.name)}${list}${total}`
  })
  const worked = functions.filter((f) => f.kind === 'value' && f.gives).map((f) => `  ${f.name}: ${SHAPES[f.gives!]} // ${quoted(f.title)}, worked out by a function, read only`)
  const totals = functions.filter((f) => f.kind === 'total' && f.gives).map((f) => `//   ${f.name}: ${SHAPES[f.gives!]} // ${quoted(f.title)}`)
  const runs = functions.filter((f) => f.kind === 'action').map((f) => `// run('${f.name}'): ${quoted(f.title)}, ${quoted(f.about)}`)
  return [
    "type Option = { id: string; name: string; color: number; progress?: 'todo' | 'doing' | 'stuck' | 'done' }",
    'interface Item {',
    '  id: string',
    '  name: string',
    ...fields,
    ...worked,
    '}',
    ...(totals.length ? ['// useBoard().totals:', ...totals] : []),
    ...runs,
    ...(named.some((n) => n.column.type === 'level') ? ["// To write a level value: { type: 'option id', parent: 'item id' }, or without parent."] : []),
  ].join('\n')
}
