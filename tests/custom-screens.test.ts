import { describe, expect, it } from 'vitest'
import { checkApp } from '../src/blocks/parts/check'
import { fromFrame, limiter, obey, PER_SECOND } from '../src/blocks/parts/html-frame'
import type { BoardActions } from '../src/blocks/views/contract'
import type { AiNative } from '../src/shared/ai'
import type { BoardData } from '../src/shared/types'
import { apply, pageIn, systemPrompt, turn } from '../src/web/features/builder/turn'

const answer = (about: string, extra: object = {}) =>
  JSON.stringify({ say: 'ok', app: { format: 1, name: 'Own', screens: [{ id: 's', name: 'S', parts: ['own'] }], parts: [{ id: 'own', type: 'html', about, ...extra }] } })
const empty = { app: null, columns: [], samples: [] }
const board = { name: 'B', groupId: 'g', wantSamples: false, custom: true }
const htmlOf = (app: { parts: object[] } | null) => app!.parts[0] as { code?: string }
/** A model that gives these answers in turn, and keeps what it was asked. */
function model(...answers: string[]) {
  const asked: string[] = []
  const ai = {
    list: async () => [{ id: 'm', name: 'M', provider: 'openai', model: 'm', url: 'https://x' }],
    post: async (_: string, __: string, body: string) => {
      asked.push(body)
      return { status: 200, text: JSON.stringify({ choices: [{ message: { content: answers.shift() } }] }) }
    },
  } as unknown as AiNative
  return { ai, asked }
}

describe('custom screens in the builder', () => {
  it('writes the page in a second request', async () => {
    const { ai, asked } = model(answer('a wheel'), 'Sure:\n```html\n<div>wheel</div>\n```')
    const { draft } = await turn(ai, empty, board, [{ role: 'user', text: 'a wheel' }], false)
    expect(htmlOf(draft.app).code).toBe('<div>wheel</div>')
    expect(asked).toHaveLength(2)
  })
  it('keeps the page while the description stays, and never takes code from the first answer', async () => {
    const first = await turn(model(answer('a wheel'), '<div>1</div>').ai, empty, board, [], false)
    const same = model(answer('a wheel', { code: '<div>sneaked</div>' }))
    const second = await turn(same.ai, first.draft, board, [], false)
    expect(htmlOf(second.draft.app).code).toBe('<div>1</div>')
    expect(same.asked[0]).not.toContain('<div>1</div>')
    const changed = model(answer('a red wheel'), '<div>2</div>')
    expect(htmlOf((await turn(changed.ai, second.draft, board, [], false)).draft.app).code).toBe('<div>2</div>')
    expect(changed.asked[1]).toContain('<div>1</div>')
  })
  it('asks again for a page that is none, and offers custom screens only where they run', async () => {
    const { ai, asked } = model(answer('x'), 'no idea', '<p>ok</p>')
    expect(htmlOf((await turn(ai, empty, board, [], false)).draft.app).code).toBe('<p>ok</p>')
    expect(asked).toHaveLength(3)
    expect(() => apply(empty, answer('x'), 'g', false)).toThrow('not available')
    expect(systemPrompt('B', [], null, false)).not.toContain('"html"')
    expect(systemPrompt('B', [], null, true)).toContain('Custom screens')
    expect(() => pageIn('nothing here')).toThrow()
  })
  it('counts the page apart from the app, with its own limit', () => {
    const app = (code: string) => JSON.parse(answer('x', { code })).app
    expect(checkApp(app('x'.repeat(90_000)), []).app).toBeDefined()
    expect(checkApp(app('x'.repeat(100_000) + 'x'), []).app).toBeUndefined()
  })
})

describe('what a custom screen may ask', () => {
  const data = {
    columns: [{ id: 'n', type: 'number', name: 'N', settings: {}, position: 'a0' }],
    groups: [{ id: 'g' }],
    items: [{ id: 'a', values: {} }, { id: 'b', values: {} }],
  } as unknown as BoardData
  const run = (message: object) => {
    const done: unknown[][] = []
    const actions = new Proxy({}, { get: (_, name) => (...args: unknown[]) => done.push([name, ...args]) }) as BoardActions
    obey(fromFrame.parse(message), data, actions, { open: (id) => done.push(['open', id]), ask: (n) => done.push(['ask', n]) })
    return done
  }
  it('takes only known messages', () => {
    for (const bad of [{ do: 'removeColumn', column: 'n' }, { do: 'purge', items: ['a'] }, { do: 'set', item: 'a', column: 'n', value: 1, extra: 1 }, 'ready', null]) expect(fromFrame.safeParse(bad).success).toBe(false)
  })
  it('checks items and values, and asks before several go to the trash', () => {
    expect(run({ do: 'set', item: 'a', column: 'n', value: 3 })).toEqual([['setValue', 'a', 'n', 3]])
    expect(run({ do: 'set', item: 'a', column: 'n', value: 'many' })).toEqual([])
    expect(run({ do: 'set', item: 'nope', column: 'n', value: 1 })).toEqual([])
    expect(run({ do: 'add', name: 'c', values: { n: 'x', other: 1 } })).toEqual([['addItem', 'g', 'c', {}]])
    expect(run({ do: 'trash', items: ['a', 'b', 'nope'] })).toEqual([['ask', 2]])
    expect(run({ do: 'open', item: 'nope' })).toEqual([])
  })
  it('drops a flood', () => {
    let time = 5000
    const allow = limiter(() => time)
    expect(Array.from({ length: PER_SECOND + 5 }, allow).filter(Boolean)).toHaveLength(PER_SECOND)
    time += 1000
    expect(allow()).toBe(true)
  })
})
