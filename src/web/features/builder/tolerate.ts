// Models send the right things in many shapes. This reads them as the one shape before the answer is checked.
import { TAG_COLORS } from '../../../blocks/columns/contract'

type Loose = Record<string, unknown>
const isObject = (x: unknown): x is Loose => typeof x === 'object' && x !== null && !Array.isArray(x)
const list = (x: unknown): unknown[] => (Array.isArray(x) ? x : [])
const STAGES = ['todo', 'doing', 'stuck', 'done']
const WORDS: Record<string, string> = { todo: 'todo', notstarted: 'todo', doing: 'doing', working: 'doing', workingon: 'doing', workingonit: 'doing', inprogress: 'doing', stuck: 'stuck', blocked: 'stuck', done: 'done', completed: 'done', finished: 'done' }
const stageOf = (o: Loose) => [o.name, o.id].map((w) => WORDS[String(w).toLowerCase().replace(/[^a-z]/g, '')]).find(Boolean)

/** Leaves out every null, which models write for "no value", and "$schema" keys copied from the format. */
const noNulls = (x: unknown): unknown =>
  Array.isArray(x) ? x.map(noNulls) : isObject(x) ? Object.fromEntries(Object.entries(x).flatMap(([k, v]) => (v === null || k === '$schema' ? [] : [[k, noNulls(v)]]))) : x

/** Tag options: as objects or plain names, under `settings` or beside it. Else the words in `used`. */
function given(change: Loose) {
  const settings = change.settings
  return [settings, isObject(settings) ? (settings.options ?? settings.choices) : undefined, change.options, change.choices].find(Array.isArray)
}

function options(words: unknown[]) {
  const found = new Map<string, Loose>()
  for (const [i, raw] of words.entries()) {
    const o: Loose = isObject(raw) ? raw : { name: raw }
    const name = String(o.name ?? o.label ?? o.id ?? '').trim().slice(0, 60)
    const id = String(o.id ?? name).slice(0, 64)
    if (!name || found.has(id)) continue
    const color = Number.isInteger(o.color) ? Math.abs(o.color as number) % TAG_COLORS : i % TAG_COLORS
    // What a type of the `level` column goes into. Tag settings leave it out.
    const inside = o.inside ?? o.parent ?? o.in
    found.set(id, { id, name, color, ...(STAGES.includes(o.progress as string) && { progress: o.progress }), ...(typeof inside === 'string' && inside && { inside }) })
  }
  const list = [...found.values()].slice(0, 100)
  // Often given as the other type's name.
  for (const o of list) {
    const into = o.inside as string | undefined
    if (into && !found.has(into)) o.inside = list.find((x) => String(x.name).toLowerCase() === into.toLowerCase())?.id ?? into
  }
  // "To do, Working, Done" sent without "progress" would track nothing: no squares, no "2 of 5 done".
  if (!list.some((o) => o.progress) && list.every(stageOf) && list.some((o) => stageOf(o) === 'done')) for (const o of list) o.progress = stageOf(o)
  return { options: list }
}

/** The answer's JSON object. Models close it too early, forget the last brackets, send it in two objects or wrap it in words. */
export function readJson(answer: string): unknown {
  const text = answer.replace(/```\s*$/, '')
  const start = text.indexOf('{')
  if (start < 0) return JSON.parse(text)
  const objects: unknown[] = []
  const open: string[] = []
  let out = ''
  let quoted = false
  for (let i = start; i < text.length; i++) {
    const c = text[i]!
    if (quoted) {
      out += c === '\\' ? c + (text[++i] ?? '') : c
      if (c === '"') quoted = false
      continue
    }
    if (c === '"') quoted = true
    else if (c === '{' || c === '[') open.push(c === '{' ? '}' : ']')
    else if (c === '}' || c === ']') {
      // Closed too early: more fields follow.
      if (open.length === 1 && /^\s*,\s*"/.test(text.slice(i + 1))) continue
      open.pop()
    }
    out += c
    if (open.length) continue
    objects.push(JSON.parse(out))
    const next = /^[\s,]*(?=\{)/.exec(text.slice(i + 1))
    if (!next) break
    i += next[0].length
    out = ''
  }
  if (open.length) objects.push(JSON.parse(out + open.reverse().join('')))
  return Object.assign({}, ...objects)
}

/** An item sent as its bare name. */
const entries = (x: unknown, most: number) =>
  list(x)
    .map((s) => (typeof s === 'string' ? { name: s } : s))
    .slice(0, most)

const many = (x: unknown) => (typeof x === 'string' ? [x] : x)
/** Column words, also sent as an object by its keys, or as objects that hold them. */
const columnWords = (x: unknown) => {
  if (isObject(x)) return Object.keys(x)
  if (!Array.isArray(x)) return many(x)
  return x.flatMap((w) => {
    if (!isObject(w)) return [w]
    const named = w.column ?? w.key ?? w.as ?? w.name
    return typeof named === 'string' ? [named] : Object.keys(w)
  })
}
const RESULTS = ['number', 'money', 'text', 'date', 'checkbox']
const GIVES: Record<string, string> = { string: 'text', boolean: 'checkbox', currency: 'money' }
const isMoney = (x: unknown) => isObject(x) && Object.keys(x).sort().join() === 'amount,currency'

/** A result sent as an action or an unknown kind: it names nothing it changes, and gives plain results. */
function kindOf(f: Loose, gives: unknown, found: { items: unknown[]; gives: unknown }[]) {
  const kind = String(f.kind).toLowerCase().trim()
  if (f.changes !== undefined || kind === 'value' || kind === 'total') return kind
  const plainly = found.some((e) => e.gives != null) && found.every((e) => typeof e.gives !== 'object' || e.gives === null || isMoney(e.gives))
  if (!RESULTS.includes(gives as string) && !plainly) return kind
  return found.some((e) => e.items.length > 1) ? 'total' : 'value'
}
/** Without the nulls at the top only: inside an example, null says "empty". */
const top = (x: Loose) => Object.fromEntries(Object.entries(x).filter(([, v]) => v !== null))
/** An example's item may hold its values apart, as the items of an answer do. */
const flat = (x: unknown) => {
  if (!isObject(x) || !isObject(x.values)) return x
  const { values, ...rest } = x
  return { ...rest, ...values }
}

function examples(f: Loose) {
  return [f.examples ?? f.example ?? []]
    .flat()
    .filter(isObject)
    .map((e) => {
      const gives = Array.isArray(e.gives) && e.gives.every((g) => isObject(g) && typeof g.name === 'string') ? Object.fromEntries((e.gives as Loose[]).map((g) => [g.name, flat(Object.fromEntries(Object.entries(g).filter(([k]) => k !== 'name')))])) : isObject(e.gives) ? Object.fromEntries(Object.entries(e.gives).map(([k, v]) => [k, flat(v)])) : e.gives
      return { items: [e.items ?? e.item ?? []].flat().map(flat), ...(isObject(e.was) && { was: flat(e.was) }), gives }
    })
}

export function tolerate(answer: unknown): unknown {
  if (!isObject(answer)) return answer
  const data = noNulls(answer) as Loose
  const samples = entries(data.samples, 12)
  const items = entries(data.items, 60)
  // A column named by a bare word says nothing to do.
  const columns = list(data.columns)
    .filter(isObject)
    .map((raw) => {
      const c: Loose = { ...raw, do: raw.do ?? (raw.type ? 'add' : raw.options ? 'options' : undefined) }
      if (c.do === 'add') c.as ??= c.key ?? c.id ?? c.name
      if (['change', 'update', 'edit', 'set', 'settings'].includes(String(c.do)) && (c.settings ?? c.options) !== undefined) c.do = 'options'
      const names = given(c)
      const follow = (isObject(c.settings) ? c.settings.follow : undefined) ?? c.follow
      const withFollow = (settings: object) => ({ ...settings, ...(typeof follow === 'boolean' && { follow }) })
      if (c.do === 'add' && (c.type === 'tag' || c.type === 'tags')) {
        const used = [...items, ...samples].flatMap((s) => (isObject(s) && isObject(s.values) ? [s.values[String(c.as)] ?? []].flat() : []))
        c.settings = options(names ?? [...new Set(used)])
      }
      if (c.do === 'add' && c.type === 'level') c.settings = withFollow(options(names ?? []))
      // Changing a list without giving one would empty it.
      if (c.do === 'options' && names) c.settings = withFollow(options(names))
      // The settings sent beside the column, not under `settings`.
      else if (c.do === 'options' && c.settings === undefined) {
        const { do: _, column: __, merge: ___, as: ____, key: _____, id: ______, name: _______, type: ________, ...beside } = c
        if (Object.keys(beside).length) c.settings = beside
      }
      return c
    })
    .filter((c) => c.do !== 'options' || c.settings !== undefined)
  // Some nest the pages as <board> shows them.
  const app = isObject(data.app) ? data.app : {}
  const screens = list(data.screens ?? app.screens)
    .filter(isObject)
    .map((s) => ({ ...s, id: String(s.id ?? s.name ?? ''), name: String(s.name ?? s.id ?? '') }))
  const functions = list(answer.functions)
    .filter(isObject)
    .map((raw) => {
      const f = top(raw)
      const word = typeof f.gives === 'string' ? f.gives.toLowerCase() : undefined
      const gives = word === undefined ? f.gives : (GIVES[word] ?? word)
      const found = examples(f)
      // A missing kind stays missing: an existing function keeps its own.
      const kind = typeof f.kind === 'string' ? kindOf(f, gives, found) : f.kind
      return { ...f, name: String(f.name ?? f.title ?? ''), ...(kind !== undefined && { kind }), ...(gives !== undefined && { gives }), ...(f.changes !== undefined && { changes: columnWords(f.changes) }), ...(f.on !== undefined && { on: columnWords(f.on) }), examples: found }
    })
  const sources = list(answer.sources)
    .filter(isObject)
    .map((raw) => {
      const s = top(raw)
      return { ...s, as: String(s.as ?? s.name ?? '') }
    })
  return { ...data, say: data.say ?? '', name: data.name ?? app.name, columns, functions, sources, items, samples, screens }
}
