// What an app may do by itself on this device: the rules a person agreed to, and the addresses.
import type { AppFunction, ReactApp } from '../../../shared/mini-app'

/** A rule that failed this many times in a row is off. */
const FAILS = 3

export interface Thing {
  /** Holds what was agreed to: a changed text is a new thing to agree to. */
  id: string
  label: string
  /** The rule's name, when it is a rule. */
  rule?: string
  /** The address, when it is one: shown whole, with its host standing out. */
  source?: { about: string; url: string; every: string }
}

const sourceId = (url: string) => `source:${url}`
export const mayRead = (appId: string, url: string) => isAllowed(appId, { id: sourceId(url), label: '' })

export const ruleThing = (f: AppFunction): Thing => ({ id: `rule:${f.name}:${f.title}|${f.about}|${f.changes?.join() ?? ''}|${f.on?.join() ?? ''}`, label: `${f.title}: ${f.about}`, rule: f.name })

export const every = (often: string) => (often === 'hour' ? 'once an hour' : 'once a day')

export const thingsOf = (app: ReactApp): Thing[] => [
  ...(app.functions?.list ?? []).filter((f) => f.kind === 'rule').map(ruleThing),
  ...(app.sources ?? []).map((s) => ({ id: sourceId(s.url), label: `${s.about}: reads ${s.url} ${every(s.every)}`, source: s })),
]

const get = <T>(store: Storage, key: string, empty: T): T => {
  try {
    return (JSON.parse(store.getItem(key) ?? 'null') as T | null) ?? empty
  } catch {
    return empty
  }
}
const fails = (appId: string) => get<Record<string, number>>(localStorage, `failed:${appId}`, {})

export const isAllowed = (appId: string, thing: Thing) => get<string[]>(localStorage, `allowed:${appId}`, []).includes(thing.id)
export const isOff = (appId: string, rule: string) => (fails(appId)[rule] ?? 0) >= FAILS

/** What to ask about: not yet answered, or switched off after it kept failing. "Not now" holds until PixBoard is closed. */
export function toAsk(appId: string, app: ReactApp): Thing[] {
  const later = get<string[]>(sessionStorage, `refused:${appId}`, [])
  return thingsOf(app).filter((t) => (t.rule && isAllowed(appId, t) && isOff(appId, t.rule)) || (!isAllowed(appId, t) && !later.includes(t.id)))
}

export function answer(appId: string, yes: Thing[], no: Thing[]) {
  const refused = new Set(no.map((t) => t.id))
  const allowed = new Set([...get<string[]>(localStorage, `allowed:${appId}`, []), ...yes.map((t) => t.id)].filter((id) => !refused.has(id)))
  localStorage.setItem(`allowed:${appId}`, JSON.stringify([...allowed]))
  sessionStorage.setItem(`refused:${appId}`, JSON.stringify([...get<string[]>(sessionStorage, `refused:${appId}`, []), ...refused]))
  forgetFailures(appId)
}

/** Notes how a rule went. True when this failure turned it off. */
export function ran(appId: string, rule: string, ok: boolean): boolean {
  const all = fails(appId)
  if (ok && !all[rule]) return false
  all[rule] = ok ? 0 : (all[rule] ?? 0) + 1
  localStorage.setItem(`failed:${appId}`, JSON.stringify(all))
  return all[rule] === FAILS
}

export const forgetFailures = (appId: string) => localStorage.removeItem(`failed:${appId}`)
