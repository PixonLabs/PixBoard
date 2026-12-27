// The names a page's code uses for the board's columns. A column keeps its name when it is renamed.
import type { Column } from '../../shared/types'

// Words the code can't use as a plain name, and names that mean something already.
const TAKEN = new Set([
  ...'id name then toJSON break case catch class const continue debugger default delete do else enum export extends false finally for function if import in instanceof new null return super switch this throw true try typeof var void while with yield let static implements interface package private protected public await arguments eval'.split(' '),
  ...Object.getOwnPropertyNames(Object.prototype),
])

function camel(name: string): string {
  const words = name.normalize('NFKD').replace(/\p{M}/gu, '').match(/[A-Za-z0-9]+/g) ?? []
  const joined = words.map((w, i) => (i ? w[0]!.toUpperCase() + w.slice(1).toLowerCase() : w.toLowerCase())).join('')
  return joined.replace(/^\d+/, '').replace(/^./, (c) => c.toLowerCase()).slice(0, 36)
}

/** The wished name when a page's code can use it and it is free, else one made from the column's own. `at` numbers a name with no letters we can use. */
export function keyFor(wished: string, name: string, at: number, keys: Record<string, string>): string {
  const free = (k: string) => !TAKEN.has(k) && !Object.hasOwn(keys, k)
  if (/^[a-z][A-Za-z0-9]{0,39}$/.test(wished) && free(wished)) return wished
  const base = camel(name) || `column${at + 1}`
  let key = base
  for (let n = 2; !free(key); n++) key = `${base}${n}`
  return key
}

/** Keeps every key there is, and gives each column without one a new one. */
export function keysFor(columns: Column[], keys: Record<string, string> = {}): Record<string, string> {
  const made = { ...keys }
  const named = new Set(Object.values(keys))
  columns.forEach((column, i) => {
    if (!named.has(column.id)) made[keyFor('', column.name, i, made)] = column.id
  })
  return made
}
