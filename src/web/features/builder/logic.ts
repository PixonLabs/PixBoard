// The functions of an app in a turn: what the first step said about them, and the request that writes their code.
import { z } from 'zod'
import { findColumnType } from '../../../blocks/columns/registry'
import { options, write } from '../../../blocks/pages/cells'
import { columnOf } from '../../../blocks/pages/functions'
import { keyFor } from '../../../blocks/pages/keys'
import type { Doubt, Example, tryFunctions } from '../../../blocks/pages/try-functions'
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

/** The list after an answer. `column` gives the key a model's word for a column stands for. Throws with every function's reason, the last try leaves those out. */
export function mergeFunctions(old: AppFunction[], said: z.infer<typeof saidFunction>[], names: string[], board: { columns: Column[]; keys: Record<string, string>; column(word: string): string | undefined }, last: boolean): { list: AppFunction[]; left: LeftOut[] } {
  let list = [...old]
  const left: LeftOut[] = []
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
      const examples: Example[] = []
      let reason = 'give 2 to 4 examples'
      for (const example of raw.examples.slice(0, 4)) {
        try {
          examples.push(readExample(shell as AppFunction, example, board))
        } catch (error) {
          reason = (error as Error).message
          if (!last) wrong(reason)
        }
      }
      if (!examples.length && !last) wrong(reason)
      // Left out: what its examples change says it.
      if (!worked && !changes?.length) {
        changes = [...new Set(examples.flatMap((e) => Object.entries(isObject(e.gives) ? e.gives : {}).flatMap(([item, v]) => (v === null ? ['trash'] : [...Object.keys(v as Loose), ...(e.items.some((x) => x.name === item) ? [] : ['add'])]))))]
        if (!changes.length) wrong('an action or a rule needs "changes"')
      }
      if (kind === 'rule' && !on?.length) wrong('a rule needs "on"')
      const parsed = appFunction.safeParse({ ...shell, ...(changes && { changes }), examples })
      if (!parsed.success) wrong(`${parsed.error.issues[0]?.path.join('.')}: ${parsed.error.issues[0]?.message}`)
      if (at < 0) list.push(parsed.data!)
      else list[at] = parsed.data!
    } catch (error) {
      left.push({ name, title: raw.title?.trim() || list[at]?.title || name, why: `Function "${name}": ${(error as Error).message.replace(`Function "${name}": `, '')}`.slice(0, 300) })
    }
  }
  if (left.length && !last) throw new Error(left.map((f) => f.why).join('\n'))
  if (list.length > 20) throw new Error('An app has at most 20 functions')
  return { list, left }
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
function readExample(f: AppFunction, example: Example, board: { columns: Column[]; keys: Record<string, string>; column(word: string): string | undefined }): Example {
  const values = (raw: Loose) =>
    Object.fromEntries(
      Object.entries(raw).map(([word, value]) => {
        if (word === 'name') return [word, String(value)]
        const key = board.column(word)
        const column = key && board.columns.find((c) => c.id === board.keys[key])
        if (!column) throw new Error(`an example names "${word}", which is no column`)
        return [key, cell(column, value)]
      }),
    )
  if (!example.items.length) throw new Error('an example has no items')
  const items = example.items.slice(0, 8).map((i, n) => ({ name: `Example ${n + 1}`, ...values(i) }))
  const out = { items, ...(example.was && { was: values(example.was) }) }
  if (f.kind === 'value' || f.kind === 'total') {
    const given = example.gives ?? null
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

export interface Written {
  app: ReactApp
  doubts: Doubt[]
  /** For the answer's card. */
  words: string
}

export interface Writing {
  step?(text: string): void
  /** How the functions are going. */
  functions?(words: string): void
}

/** Writes the file of functions with a request of its own, and tries it before taking it. */
export async function writeFunctions(ai: AiNative, app: ReactApp, columns: Column[], writes: string[], sources: Record<string, unknown>, check: typeof tryFunctions, swap: boolean, on: Writing): Promise<Written> {
  const list = app.functions!.list
  const system = functionPrompt(app, columns)
  const read = (app.sources ?? []).map((s) => `sources.${s.as}: ${asData(s.about)}, answered: ${shapeOf(sources[s.as])}`)
  const wish = `<functions>${asData(list)}</functions>${read.length ? `\n<sources>\n${read.join('\n')}\n</sources>` : ''}${app.functions!.code ? `\nThis is the file as it is now. Change what the list asks for, and keep the rest:\n${app.functions!.code}` : ''}`
  const messages: Message[] = [{ role: 'user', text: wish }]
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
    try {
      code = codeIn(text)
      if (!/^export\b/m.test(code)) throw new Error('The answer held no TypeScript with exported functions')
      const pages = app.screens.reduce((n, s) => n + (s.code?.length ?? 0), 0)
      on.functions?.('Checking the functions…')
      on.step?.('Checking the functions')
      if (code.length > 30 * 1024 || code.length + pages > CODE_SIZE) problems = ['The file is too big. Make it much shorter']
      else ({ problems, doubts } = await check(code, app, columns, sources))
    } catch (error) {
      problems = [(error as Error).message]
    }
    const seen = doubts.map((d) => JSON.stringify(d))
    // The same result twice, or no more tries: the difference is for the person to settle.
    if (!problems.length && (!doubts.length || attempt === TRIES || seen.every((d) => doubted.includes(d)))) {
      const right = list.filter((f) => writes.includes(f.name)).reduce((n, f) => n + f.examples.length, 0) - doubts.filter((d) => writes.includes(d.name)).length
      const words = `${writes.length} written${doubts.length ? `, ${count(doubts.length, 'example')} to check` : right ? `, ${count(right, 'example')} right` : ''}`
      return { app: { ...app, functions: { code, list } }, doubts, words }
    }
    doubted = seen
    const wrong = problems.length
      ? `PixBoard ran your functions and they failed:\n${problems.map((p) => `- ${p.slice(0, 500)}`).join('\n')}\nSend the whole corrected file, TypeScript only.`
      : `PixBoard ran your functions on their examples:\n${doubts.map((d) => `- ${d.name}, example ${d.at + 1}: expected ${asData(list.find((f) => f.name === d.name)!.examples[d.at]!.gives)}, got ${asData(d.got)}`.slice(0, 500)).join('\n')}\nIf your code is right and the example is wrong, send the same code again. Else send the whole corrected file. TypeScript only.`
    console.error('Refused functions:', wrong, text)
    if (attempt === TRIES) throw new AiError(`The functions could not be made (${problems[0]!.slice(0, 200)}). Nothing changed.`)
    on.functions?.(`A function had a mistake. Fixing it, try ${attempt + 1} of ${TRIES}`)
    on.step?.(problems.length ? `A function had a mistake: ${problems[0]!.slice(0, 200)}` : 'An example and the code disagree. Asking again')
    refused.push(by)
    messages.push({ role: 'assistant', text }, { role: 'user', text: wrong })
  }
}
