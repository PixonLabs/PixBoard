// Turns a page's TSX into what the frame runs: plain JavaScript with the freeze guard, and one stylesheet.
// Loaded only when a page opens: see page.tsx. Nothing here may need eval, which the app's own screens don't have.
import { parse } from 'acorn'
import { full } from 'acorn-walk'
import { transform } from 'sucrase'
import { compile } from 'tailwindcss'
import tailwind from 'tailwindcss/index.css?raw'
import looks from '../../web/ui/looks.css?raw'
import theme from '../../web/ui/theme.css?raw'

// The pieces' own class names, so that one stylesheet has everything.
const sources = import.meta.glob<string>(['../parts/*.{ts,tsx}', './kit/*.{ts,tsx}', '../columns/*.tsx', '../columns/*/ui.tsx', '../../web/ui/*.{ts,tsx}'], { query: '?raw', import: 'default', eager: true })
const words = (text: string) => text.match(/[^\s"'`<>{}=;]+/g) ?? []
const ours = [...new Set(Object.values(sources).flatMap(words))]
// The frame shows the app's own light behind it.
// The space at the end keeps the last things on a page clear of the board's floating app button.
const style = `${theme.replace("@import '@fontsource-variable/rubik';", '')}\n${looks}\nbody{background:transparent}body::before{display:none}#root{padding-bottom:4.5rem}`

interface Node {
  type: string
  start: number
  end: number
  body?: Node
}

/** Puts a call to the freeze guard into every loop and function. */
function guard(code: string): string {
  // Text to put at a place: first what closes there, then what opens there.
  const opens = new Map<number, string>()
  const closes = new Map<number, string>()
  // Children come before their parents, so an outer opening goes in front and an outer closing behind.
  const open = (at: number, text: string) => opens.set(at, text + (opens.get(at) ?? ''))
  const wrap = (node: Node, before: string, after: string) => {
    open(node.start, before)
    closes.set(node.end, (closes.get(node.end) ?? '') + after)
  }
  full(parse(code, { ecmaVersion: 'latest', sourceType: 'script' }), (found) => {
    const node = found as unknown as Node
    const body = node.body
    if (/^(For|While|DoWhile)/.test(node.type)) {
      if (body!.type === 'BlockStatement') open(body!.start + 1, '__tick();')
      else wrap(body!, '{__tick();', '}')
    } else if (/Function/.test(node.type)) {
      if (body!.type === 'BlockStatement') open(body!.start + 1, '__tick();')
      // An arrow that is one expression.
      else wrap(body!, '(__tick(),', ')')
    }
  })
  let out = ''
  let last = 0
  for (const at of [...new Set([...opens.keys(), ...closes.keys()])].sort((a, b) => a - b)) {
    out += code.slice(last, at) + (closes.get(at) ?? '') + (opens.get(at) ?? '')
    last = at
  }
  return out + code.slice(last)
}

function toJs(tsx: string): string {
  // The guard's own name would let a page switch it off.
  if (tsx.includes('__tick')) throw new Error('The name __tick is taken')
  try {
    const { code } = transform(tsx, { transforms: ['typescript', 'jsx', 'imports'], jsxRuntime: 'automatic', production: true, disableESTransforms: true })
    return guard(code)
  } catch (error) {
    throw atLine(error)
  }
}

function atLine(error: unknown): Error {
  const { message, loc } = error as Error & { loc?: { line: number } }
  const line = loc?.line ?? /\((\d+):\d+\)/.exec(message)?.[1]
  const what = message.replace(/^.*?Error transforming [^:]*:\s*/, '').replace(/\s*\(\d+:\d+\)/, '')
  return new Error(`Line ${line ?? '?'}: ${what}`.slice(0, 500))
}

/** An app's functions as plain JavaScript. No guard: the frame they run in ends what takes too long. */
export function compileFunctions(ts: string): string {
  try {
    const { code } = transform(ts, { transforms: ['typescript', 'imports'], disableESTransforms: true })
    // Sucrase lets some mistakes through, such as a name declared twice.
    parse(code, { ecmaVersion: 'latest', sourceType: 'script' })
    return code
  } catch (error) {
    throw atLine(error)
  }
}

export async function compilePage(tsx: string): Promise<{ js: string; css: string }> {
  const js = toJs(tsx)
  const tw = await compile(style, { loadStylesheet: async (id) => ({ path: id, base: '', content: id === 'tailwindcss' ? tailwind : '' }) })
  return { js, css: tw.build([...ours, ...words(tsx)]) }
}
