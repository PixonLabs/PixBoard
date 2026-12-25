import { beforeEach, expect, test } from 'vitest'
import { byRecent, markOpened } from '../src/web/app/recent'

beforeEach(() => {
  const saved = new Map<string, string>()
  Object.assign(globalThis, { localStorage: { getItem: (k: string) => saved.get(k) ?? null, setItem: (k: string, v: string) => saved.set(k, v) } })
})

test('the last opened board comes first, and the rest keep their order', () => {
  const boards = [{ id: 'a' }, { id: 'b' }, { id: 'c' }, { id: 'd' }]
  markOpened('c')
  markOpened('d')
  markOpened('c')
  expect(byRecent(boards).map((b) => b.id)).toEqual(['c', 'd', 'a', 'b'])
})
