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
      return c
    })
    .filter((c) => c.do !== 'options' || c.settings !== undefined)
  // Some nest the pages as <board> shows them.
  const app = isObject(data.app) ? data.app : {}
  const screens = list(data.screens ?? app.screens)
    .filter(isObject)
    .map((s) => ({ ...s, id: String(s.id ?? s.name ?? ''), name: String(s.name ?? s.id ?? '') }))
  return { ...data, say: data.say ?? '', name: data.name ?? app.name, columns, items, samples, screens }
}
