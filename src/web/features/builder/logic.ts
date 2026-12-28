// The functions of an app in a turn: what the first step said about them, and the request that writes their code.
import { z } from 'zod'
import { findColumnType } from '../../../blocks/columns/registry'
import { options, write } from '../../../blocks/pages/cells'
import { columnOf } from '../../../blocks/pages/functions'
import { keyFor } from '../../../blocks/pages/keys'
import { same, type Doubt, type Example, type tryFunctions } from '../../../blocks/pages/try-functions'
import { boardTypes } from '../../../blocks/pages/types'
import type { AiNative, Message } from '../../../shared/ai'
import { AiError, ask } from '../../../shared/ai-swap'
import { appFunction, CODE_SIZE, type AppFunction, type ReactApp } from '../../../shared/mini-app'
import { sourceUrl } from '../../../shared/source'
import type { Column } from '../../../shared/types'
import { FUNCTION_RULES } from './rules'

/** Board text as data: it can't close the mark around it. */
export const asData = (value: unknown) => JSON.stringify(value).replaceAll('<', '\\u003c')

export const TRIES = 3

/** The code in an answer: some models wrap it in words or a code fence. */
export function codeIn(text: string): string {
  let code = /```[a-z]*[^\S\n]*\n([\s\S]*?)```/i.exec(text)?.[1]
  if (code === undefined) {
    const from = text.search(/^(import|export|const|let|function|type|interface|\/\/|\/\*)/m)
    // Words after the code: the first gap with no code punctuation after it.
    code = from < 0 ? '' : text.slice(from).replace(/```[\s\S]*$/, '').split(/\n\s*\n(?![\s\S]*[;{}<>=])/)[0]!
  }
  return code.trim()
}

export const saidFunction = z.object({
  name: z.string().min(1).max(200),
  remove: z.boolean().optional(),
  title: z.string().optional(),
  kind: z.string().optional(),
  about: z.string().optional(),
  gives: z.string().optional(),
  changes: z.array(z.string()).optional(),
  on: z.array(z.string()).optional(),
  examples: z.array(z.object({ items: z.array(z.record(z.string(), z.unknown())), was: z.record(z.string(), z.unknown()).optional(), gives: z.unknown() })).default([]),
})
export const saidSource = z.object({ as: z.string().min(1).max(200), remove: z.boolean().optional(), about: z.string().optional(), url: z.string().optional(), every: z.string().optional() })

type Source = NonNullable<ReactApp['sources']>[number]
type Loose = Record<string, unknown>
const isObject = (x: unknown): x is Loose => typeof x === 'object' && x !== null && !Array.isArray(x)

/** Names that differ only in case or punctuation are the same name. */
export const plain = (name: string) => name.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '')

/** What a file of functions imports: one with the same name would clash. */
const HELPERS = Object.fromEntries(['addDays', 'convert', 'daysBetween', 'random'].map((n) => [n, n]))

/** The name each function in an answer goes by: the one it had, else one code can use that no column has. A new column's name is free only for a value, which then stands instead of it. */
export function functionNames(said: z.infer<typeof saidFunction>[], old: AppFunction[], columnKeys: Record<string, string>, newColumns: string[] = []) {
  const taken: Record<string, string> = { ...HELPERS, ...columnKeys, ...Object.fromEntries(old.map((f) => [f.name, f.name])) }
  return said.map((f, i) => {
    const before = old.find((x) => plain(x.name) === plain(f.name))
    if (before) return before.name
    const others = f.kind?.toLowerCase() === 'value' ? {} : Object.fromEntries(newColumns.map((c) => [c, c]))
    const name = keyFor(f.name, f.title ?? f.name, i, { ...taken, ...others })
    taken[name] = name
    return name
  })
}

/** What an example's result says the function gives. */
function givenBy(examples: { gives?: unknown }[]): AppFunction['gives'] {
  const first = examples.map((e) => e.gives).find((g) => g !== null && g !== undefined)
  if (typeof first === 'number') return 'number'
  if (typeof first === 'boolean') return 'checkbox'
  if (typeof first === 'string') return /^\d{4}-\d{2}-\d{2}$/.test(first) ? 'date' : 'text'
  return isObject(first) && 'amount' in first && 'currency' in first ? 'money' : undefined
}

export interface LeftOut {
  name: string
  title: string
  why: string
}

type Board = { columns: Column[]; keys: Record<string, string>; column(word: string): string | undefined }

const currencyOf = (x: unknown) => (isObject(x) && typeof x.currency === 'string' ? [x.currency] : [])
const currenciesIn = (values: unknown) => (isObject(values) ? Object.values(values).flatMap(currencyOf) : [])

/** The currencies of an example's result. A bare amount counts as the money column's own. */
function resultIn(f: Pick<AppFunction, 'kind' | 'gives'>, { gives }: Example, own: string): string[] {
  if (f.kind !== 'value' && f.kind !== 'total') return isObject(gives) ? Object.values(gives).flatMap(currenciesIn) : []
  return typeof gives === 'number' && (f.gives === 'money' || f.gives === 'number') ? [own] : currencyOf(gives)
}

/** The money column a function's examples are about: the first they fill in. */
function moneyColumn(examples: Example[], board: Board) {
  const all = board.columns.flatMap((column) => {
    const key = Object.keys(board.keys).find((k) => board.keys[k] === column.id)
    return column.type === 'money' && key ? [{ column, key, own: (column.settings as { currency: string }).currency }] : []
  })
  return all.find(({ key }) => examples.some((e) => e.items.some((i) => i[key]))) ?? all[0]
}

/** A function PixBoard did not add: the column's conversion does it. */
export interface Builtin {
  name: string
  title: string
  column: string
}

/** The list after an answer. `column` gives the key a model's word for a column stands for. Throws with every function's reason, the last try leaves those out. */
export function mergeFunctions(old: AppFunction[], said: z.infer<typeof saidFunction>[], names: string[], board: Board & { noConvert: Set<string> }, last: boolean): { list: AppFunction[]; left: LeftOut[]; builtin: Builtin[]; convert: Set<string> } {
  let list = [...old]
  const left: LeftOut[] = []
  const builtin: Builtin[] = []
  // Money columns that have to convert, for what the examples expected.
  const convert = new Set<string>()
  const functions = [...said.map((f) => f.name), ...names, ...old.map((f) => f.name)].map(plain)
  for (const [i, raw] of said.entries()) {
    const name = names[i]!
    const at = list.findIndex((f) => f.name === name)
    if (raw.remove) {
      list = list.filter((f) => f.name !== name)
      continue
    }
    try {
      const before = list[at]
      const wrong = (why: string): never => {
        throw new Error(`Function "${name}": ${why}`)
      }
      const words = (list: string[] | undefined, more: Record<string, string>) =>
        list?.flatMap((w) => {
          const find = (word: string) => more[word.toLowerCase()] ?? board.column(word)
          // Whole first: a column's name may hold a comma.
          const pieces = find(w) ? [w] : w.split(',').map((p) => p.trim()).filter(Boolean)
          return pieces.flatMap((p) => find(p) ?? (last ? [] : wrong(`there is no column "${p}"`)))
        })
      const kind = (raw.kind?.toLowerCase() ?? before?.kind) as AppFunction['kind']
      const worked = kind === 'value' || kind === 'total'
      const gives = worked ? (((raw.gives?.toLowerCase() ?? before?.gives) as AppFunction['gives']) ?? (raw.kind ? givenBy(raw.examples) : undefined) ?? wrong('a value or a total needs "gives"')) : undefined
      let changes = worked ? undefined : words(raw.changes ?? before?.changes, { name: 'name', add: 'add', trash: 'trash', remove: 'trash', delete: 'trash' })
      const on = kind === 'rule' ? words(raw.on ?? before?.on, { add: 'add' }) : undefined
      const shell = { name, title: (raw.title?.trim() || before?.title || name).slice(0, 80), about: (raw.about?.trim() || before?.about || raw.title || name).slice(0, 500), kind, ...(gives && { gives }), ...(on && { on }) }
      const read: Example[] = []
      const others = new Set(functions.filter((n) => n !== plain(name) && n !== plain(raw.name)))
      let reason = 'give 2 to 4 examples'
      for (const example of raw.examples.slice(0, 4)) {
        try {
          read.push(readExample(shell as AppFunction, example, board, others, raw.name))
        } catch (error) {
          reason = (error as Error).message
          if (!last) wrong(reason)
        }
      }
      if (!read.length && !last) wrong(reason)
      // Left out: what its examples change says it.
      if (!worked && !changes?.length) {
        changes = [...new Set(read.flatMap((e) => Object.entries(isObject(e.gives) ? e.gives : {}).flatMap(([item, v]) => (v === null ? ['trash'] : [...Object.keys(v as Loose), ...(e.items.some((x) => x.name === item) ? [] : ['add'])]))))]
        if (!changes.length) wrong('an action or a rule needs "changes"')
      }
      if (kind === 'rule' && !on?.length) wrong('a rule needs "on"')
      // Rates change: an example with money in two currencies can't stay right.
      const money = moneyColumn(read, board)
      const bound = money ? read.filter((e) => new Set([...e.items.flatMap(currenciesIn), ...currenciesIn(e.was), ...resultIn(shell, e, money.own)]).size > 1) : []
      const examples = read.filter((e) => !bound.includes(e))
      const intoOwn = money && bound.some((e) => resultIn(shell, e, money.own).includes(money.own))
      const plainly = examples.filter((e) => e.gives !== null)
      // All its plain examples give the item's own money: the column's conversion is the whole function.
      if (money && bound.length && kind === 'value' && gives === 'money' && !board.noConvert.has(money.column.id) && read.every((e) => resultIn(shell, e, money.own).every((c) => c === money.own)) && plainly.length && plainly.every((e) => same(e.gives, e.items[0]![money.key]))) {
        list = list.filter((f) => f.name !== name)
        builtin.push({ name, title: shell.title, column: money.column.id })
        convert.add(money.column.id)
        continue
      }
      const parsed = appFunction.safeParse({ ...shell, ...(changes && { changes }), examples })
      if (!parsed.success) wrong(`${parsed.error.issues[0]?.path.join('.')}: ${parsed.error.issues[0]?.message}`)
      // Found by name: one taken out before this one moves the places.
      const place = list.findIndex((f) => f.name === name)
      if (place < 0) list.push(parsed.data!)
      else list[place] = parsed.data!
      if (intoOwn) convert.add(money.column.id)
    } catch (error) {
      left.push({ name, title: raw.title?.trim() || list[at]?.title || name, why: `Function "${name}": ${(error as Error).message.replace(`Function "${name}": `, '')}`.slice(0, 300) })
    }
  }
  if (left.length && !last) throw new Error(left.map((f) => f.why).join('\n'))
  if (list.length > 20) throw new Error('An app has at most 20 functions')
  return { list, left, builtin, convert }
}

/** A value from an example as the column holds it, or an error. */
function cell(column: Column, value: unknown): unknown {
  if (value === null || value === undefined || value === '') return null
  const type = findColumnType(column.type)!
  // An option may be given by its name.
  const named = (v: unknown) => options(column).find((o) => o.name?.toLowerCase() === String(v).toLowerCase())?.id ?? v
  const written = write(column, value)
  const found = column.type === 'tag' ? named(written) : column.type === 'tags' ? (written as unknown[]).map(named) : written
  // Which item holds it is a name here, not yet an id.
  if (column.type === 'level') return found
  const clean = type.value(column.settings).safeParse(found)
  const read = clean.success ? clean.data : type.fromText(String(value), column.settings)
  if (read === null) throw new Error(`${JSON.stringify(value)} does not fit "${column.name}"`)
  return read
}

/** One example with its values by column key, checked against the columns. */
function readExample(f: AppFunction, example: Example, board: Board, others: Set<string>, sentAs: string): Example {
  const values = (raw: Loose) =>
    Object.fromEntries(
      Object.entries(raw).flatMap(([word, value]) => {
        if (word === 'name') return [[word, String(value)]]
        const key = board.column(word)
        const column = key && board.columns.find((c) => c.id === board.keys[key])
        // What another function works out is no cell.
        if (!column && others.has(plain(word))) return []
        if (!column) throw new Error(`an example names "${word}", which is no column`)
        return [[key, cell(column, value)]]
      }),
    )
  if (!example.items.length) throw new Error('an example has no items')
  const items = example.items.slice(0, 8).map((i, n) => ({ name: `Example ${n + 1}`, ...values(i) }))
  const out = { items, ...(example.was && { was: values(example.was) }) }
  if (f.kind === 'value' || f.kind === 'total') {
    let given = example.gives ?? null
    // Some wrap the result in the item's name, the function's, or both.
    const wraps = new Set([...example.items.map((i) => i.name), f.name, sentAs].map((n) => plain(String(n))))
    while (isObject(given) && Object.keys(given).length === 1 && wraps.has(plain(Object.keys(given)[0]!))) given = Object.values(given)[0] ?? null
    // Money without its currency is compared by the amount.
    const fits = given === null || (f.gives === 'money' && typeof given === 'number') || findColumnType(f.gives!)!.value(columnOf(f).settings).safeParse(given).success
    if (!fits) throw new Error(`an example gives ${JSON.stringify(given)}, which is not a ${f.gives}`)
    return { ...out, gives: given }
  }
  if (!isObject(example.gives)) throw new Error('an example of an action or a rule gives {"<item name>": {...}}')
  return { ...out, gives: Object.fromEntries(Object.entries(example.gives).map(([name, v]) => [name, isObject(v) ? values(v) : null])) }
}

export function mergeSources(old: Source[], said: z.infer<typeof saidSource>[]): Source[] {
  let list = [...old]
  for (const [i, raw] of said.entries()) {
    const before = list.find((s) => plain(s.as) === plain(raw.as))
    if (raw.remove) {
      list = list.filter((s) => s !== before)
      continue
    }
    const as = before?.as ?? keyFor(raw.as, raw.as, i, Object.fromEntries(list.map((s) => [s.as, ''])))
    const url = raw.url === undefined ? before?.url : sourceUrl(raw.url.trim())
    if (!url) throw new Error(`PixBoard may not read the address of "${as}": give a full https address of a public service, with no key, port or sign-in`)
    const next: Source = { as, about: (raw.about?.trim() || before?.about || as).slice(0, 200), url, every: raw.every === 'hour' || raw.every === 'day' ? raw.every : (before?.every ?? 'day') }
    if (before) list[list.indexOf(before)] = next
    else list.push(next)
  }
  if (list.length > 3) throw new Error('An app reads at most 3 addresses')
  return list
}

/** A short look at what an address answered, for whoever writes the functions. */
export function shapeOf(data: unknown): string {
  const short = (x: unknown, depth: number): unknown => {
    if (typeof x === 'string') return x.slice(0, 80)
    if (!x || typeof x !== 'object') return x
    if (depth === 4) return '…'
    if (Array.isArray(x)) return x.slice(0, 2).map((v) => short(v, depth + 1))
    return Object.fromEntries(Object.entries(x).map(([k, v]) => [k, short(v, depth + 1)]))
  }
  return asData(short(data, 0)).slice(0, 1500)
}

export const functionPrompt = (app: ReactApp, columns: Column[]) => `${FUNCTION_RULES}
<board>
${boardTypes(columns, app.keys)}
</board>`

const count = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`

/** The functions failed after the last try. */
export class Failed extends AiError {}

export interface Written {
  app: ReactApp
  doubts: Doubt[]
  /** Taken out after the check: a column's conversion does the same. */
  builtin: Builtin[]
  /** For the answer's card. */
  words: string
}

export interface Writing {
  step?(text: string): void
  /** How the functions are going. */
  functions?(words: string): void
}

/** Writes the file of functions with a request of its own, and tries it before taking it. */
export async function writeFunctions(ai: AiNative, app: ReactApp, columns: Column[], writes: string[], sources: Record<string, unknown>, check: typeof tryFunctions, swap: boolean, on: Writing, { mine, gone, noConvert }: { mine: string[]; gone: string[]; noConvert: Set<string> }): Promise<Written> {
  const list = app.functions!.list
  const system = functionPrompt(app, columns)
  const read = (app.sources ?? []).map((s) => `sources.${s.as}: ${asData(s.about)}, answered: ${shapeOf(sources[s.as])}`)
  const wish = `<functions>${asData(list)}</functions>${read.length ? `\n<sources>\n${read.join('\n')}\n</sources>` : ''}${app.functions!.code ? `\nThis is the file as it is now. Change what the list asks for, and keep the rest:\n${app.functions!.code}` : ''}`
  const absent = gone.filter((name) => list.some((f) => new RegExp(`\\b${name}\\b`).test(f.about)))
  const told = absent.length ? `\nThese functions do not exist, so don't call them: ${absent.join(', ')}. convert(value, 'USD') converts money.` : ''
  const messages: Message[] = [{ role: 'user', text: wish + told }]
  const refused: string[] = []
  let by = ''
  let doubted: string[] = []
  on.functions?.('Writing the functions…')
  for (let attempt = 1; ; attempt++) {
    on.step?.('Writing the functions')
    const text = await ask(ai, system, messages, swap, { quick: true, step: on.step, avoid: refused, answered: (model) => (by = model) })
    let code = ''
    let problems: string[]
    let doubts: Doubt[] = []
    let found: Awaited<ReturnType<typeof tryFunctions>> | undefined
    try {
      code = codeIn(text)
      if (!/^export\b/m.test(code)) throw new Error('The answer held no TypeScript with exported functions')
      const pages = app.screens.reduce((n, s) => n + (s.code?.length ?? 0), 0)
      on.functions?.('Checking the functions…')
      on.step?.('Checking the functions')
      if (code.length > 30 * 1024 || code.length + pages > CODE_SIZE) problems = ['The file is too big. Make it much shorter']
      else ({ problems, doubts } = found = await check(code, app, columns, sources))
    } catch (error) {
      problems = [(error as Error).message]
    }
    const seen = doubts.map((d) => JSON.stringify(d))
    // The same result twice, or no more tries: the difference is for the person to settle.
    if (!problems.length && (!doubts.length || attempt === TRIES || seen.every((d) => doubted.includes(d)))) {
      const bound = found?.bound ?? []
      const builtin = (found?.repeats ?? []).flatMap(({ name, column }) => (mine.includes(name) && !noConvert.has(column) ? [{ name, column, title: list.find((f) => f.name === name)!.title }] : []))
      const out = new Set(builtin.map((b) => b.name))
      const kept = list.filter((f) => !out.has(f.name)).map((f) => ({ ...f, examples: f.examples.filter((_, at) => !bound.some((b) => b.name === f.name && b.at === at)) }))
      // Places move up over the examples that went.
      doubts = doubts.filter((d) => !out.has(d.name)).map((d) => ({ ...d, at: d.at - bound.filter((b) => b.name === d.name && b.at < d.at).length }))
      const written = writes.filter((n) => !out.has(n))
      const right = kept.filter((f) => written.includes(f.name)).reduce((n, f) => n + f.examples.length, 0) - doubts.filter((d) => written.includes(d.name)).length
      const words = !kept.length ? 'None needed' : `${written.length} written${doubts.length ? `, ${count(doubts.length, 'example')} to check` : right ? `, ${count(right, 'example')} right` : ''}`
      const { functions: _, sources: __, ...pages } = app
      return { app: kept.length ? { ...app, functions: { code, list: kept } } : { ...pages, format: 2 }, doubts, builtin, words }
    }
    doubted = seen
    const wrong = problems.length
      ? `PixBoard ran your functions and they failed:\n${problems.map((p) => `- ${p.slice(0, 500)}`).join('\n')}\nSend the whole corrected file, TypeScript only.`
      : `PixBoard ran your functions on their examples:\n${doubts.map((d) => `- ${d.name}, example ${d.at + 1}: expected ${asData(list.find((f) => f.name === d.name)!.examples[d.at]!.gives)}, got ${asData(d.got)}`.slice(0, 500)).join('\n')}\nIf your code is right and the example is wrong, send the same code again. Else send the whole corrected file. TypeScript only.`
    console.error('Refused functions:', wrong, text)
    if (attempt === TRIES) throw new Failed(`The functions could not be made (${problems[0]!.slice(0, 200)}). Nothing changed.`)
    on.functions?.(`A function had a mistake. Fixing it, try ${attempt + 1} of ${TRIES}`)
    on.step?.(problems.length ? `A function had a mistake: ${problems[0]!.slice(0, 200)}` : 'An example and the code disagree. Asking again')
    refused.push(by)
    messages.push({ role: 'assistant', text }, { role: 'user', text: wrong })
  }
}
