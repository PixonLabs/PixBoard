import { describe, expect, it } from 'vitest'
import { checkApp } from '../src/blocks/parts/check'
import { fromFrame, limiter, obey, PER_SECOND } from '../src/blocks/parts/html-frame'
import type { BoardActions } from '../src/blocks/views/contract'
import type { BoardData } from '../src/shared/types'

const app = (code: string) => ({ format: 1, name: 'Own', screens: [{ id: 's', name: 'S', parts: ['own'] }], parts: [{ id: 'own', type: 'html', about: 'x', code }] })

describe('custom screens of old apps', () => {
  it('counts the page apart from the app, with its own limit', () => {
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
