// What the app sends a page's frame, for the screen a person sees and for the hidden check.
import fontRules from '@fontsource-variable/rubik/index.css?raw'
import { rates } from '../../shared/rates'
import type { BoardData } from '../../shared/types'
import type { Post } from '../parts/locked'

/** Pages run only where the app's own network rules are: the installed apps. See vite.config.ts. */
export const locked = () => Boolean(document.querySelector('meta[http-equiv="Content-Security-Policy" i]'))

const files = import.meta.glob<string>('/node_modules/@fontsource-variable/rubik/files/*-wght-normal.woff2', { query: '?url', import: 'default', eager: true })

let loaded: Promise<{ family: string; data: ArrayBuffer; descriptors: FontFaceDescriptors }[]> | undefined
/** Our font as bytes: the frame has no network to load it with. */
function fonts() {
  loaded ??= Promise.all(
    [...fontRules.matchAll(/@font-face\s*{([^}]*)}/g)].map(async ([, rule]) => {
      const name = /files\/([^)]+\.woff2)/.exec(rule!)![1]!
      const url = Object.entries(files).find(([path]) => path.endsWith(`/${name}`))![1]
      return { family: 'Rubik Variable', data: await (await fetch(url)).arrayBuffer(), descriptors: { weight: '300 900', unicodeRange: /unicode-range:\s*([^;]+)/.exec(rule!)![1]! } }
    }),
    // Without them the page shows in the system's font.
  ).catch(() => [])
  return loaded
}

export function themeNow() {
  const root = document.documentElement
  return { type: 'theme', theme: root.dataset.theme ?? 'light', look: root.dataset.look ?? 'glass', clear: getComputedStyle(root).getPropertyValue('--clear').trim(), dir: root.dir || 'ltr' }
}

type Shown = Pick<BoardData, 'columns' | 'items'> & { totals?: Record<string, unknown> }
export const dataOf = (data: Shown, keys: Record<string, string>, only?: string) => ({ type: 'data', data: { columns: data.columns, items: data.items, keys, totals: data.totals, only }, rates: rates() })

/** Everything a new frame needs, the code last. */
export async function boot(post: Post, page: { js: string; css: string }, data: Shown, keys: Record<string, string>, saved: Record<string, unknown>, only?: string) {
  post({ type: 'fonts', fonts: await fonts() })
  post({ type: 'saved', saved })
  post(themeNow())
  post(dataOf(data, keys, only))
  post({ type: 'code', ...page })
}
