// What the addresses of an app answered, kept on this device so the app works without a connection.
import { useEffect, useState } from 'react'
import { sourceData } from '../../../shared/source'
import type { ReactApp } from '../../../shared/mini-app'
import { readSource } from '../../platform/source'

export type Source = NonNullable<ReactApp['sources']>[number]
export interface Read {
  /** By name. null: not allowed, or never read. */
  data: Record<string, unknown>
  /** One line for each allowed address with no answer at all. */
  problems: string[]
}

interface Kept {
  text?: string
  at?: number
  /** The last time it was asked, also without an answer. */
  tried: number
}

const HOUR = 3_600_000

// IndexedDB: it works from every origin the app has, the desktop's app:// too.
function store<T>(mode: IDBTransactionMode, run: (s: IDBObjectStore) => IDBRequest<T>): Promise<T | undefined> {
  return new Promise<T | undefined>((done, fail) => {
    const open = indexedDB.open('pixboard-sources')
    open.onupgradeneeded = () => open.result.createObjectStore('read')
    open.onerror = () => fail(open.error)
    open.onsuccess = () => {
      const request = run(open.result.transaction('read', mode).objectStore('read'))
      request.onsuccess = () => done(request.result)
      request.onerror = () => fail(request.error)
      request.transaction!.addEventListener('complete', () => open.result.close())
    }
  }).catch((error: unknown) => {
    console.error(error)
    return undefined
  })
}
const get = (url: string) => store<Kept>('readonly', (s) => s.get(url))
const put = (url: string, kept: Kept) => store('readwrite', (s) => s.put(kept, url))

async function read(url: string): Promise<string> {
  if (!readSource) throw new Error('PixBoard cannot read addresses here')
  const text = await readSource(url)
  await put(url, { text, at: Date.now(), tried: Date.now() })
  return text
}

/** For the builder, which needs the reason when it fails: a failed address may be tried again at once. */
export async function readNow(url: string): Promise<string> {
  const found = await get(url)
  return found?.text !== undefined && Date.now() - found.at! < HOUR ? found.text : read(url)
}

const going = new Map<string, Promise<string | null>>()

/** The kept answer while it is fresh, else read again, never more than once an hour. The old one stays when that fails. */
function latest(url: string, every: Source['every']): Promise<string | null> {
  let found = going.get(url)
  if (!found) {
    found = (async () => {
      const kept = await get(url)
      if (kept?.text !== undefined && Date.now() - kept.at! < (every === 'hour' ? HOUR : 24 * HOUR)) return kept.text
      if (kept && Date.now() - kept.tried < HOUR) return kept.text ?? null
      try {
        return await read(url)
      } catch (error) {
        console.error(error)
        await put(url, { ...kept, tried: Date.now() })
        return kept?.text ?? null
      }
    })().finally(() => going.delete(url))
    going.set(url, found)
  }
  return found
}

export async function sourcesOf(sources: Source[], allowed: (url: string) => boolean): Promise<Read> {
  const made: Read = { data: {}, problems: [] }
  for (const s of sources) {
    const text = allowed(s.url) ? await latest(s.url, s.every) : null
    made.data[s.as] = text === null ? null : sourceData(text)
    if (text === null && allowed(s.url)) made.problems.push(`Could not read “${s.about}” from the internet, and nothing is kept from before.`)
  }
  return made
}

export function useSources(sources: Source[] | undefined, allowed: (url: string) => boolean): Read | undefined {
  const [made, setMade] = useState<Read>()
  const key = JSON.stringify(sources?.map((s) => [s, allowed(s.url)]))
  useEffect(() => {
    if (!sources) return setMade(undefined)
    let gone = false
    const look = () => void sourcesOf(sources, allowed).then((next) => !gone && setMade((old) => (JSON.stringify(old) === JSON.stringify(next) ? old : next)))
    look()
    const timer = setInterval(look, HOUR / 6)
    return () => {
      gone = true
      clearInterval(timer)
    }
  }, [key])
  return made
}
