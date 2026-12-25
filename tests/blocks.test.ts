import { describe, expect, it } from 'vitest'
import { cellText, columnTypes, findColumnType, itemProgress, progressColumn } from '../src/blocks/columns/registry'
import { templates } from '../src/blocks/templates/registry'
import type { Column, Item } from '../src/shared/types'

const column = (id: string, type: string, settings: unknown = findColumnType(type)?.defaultSettings ?? {}): Column => ({ id, type, name: type, settings, position: id })
const item = (values: Record<string, unknown>): Item => ({ id: 'i', groupId: 'g', name: 'x', notes: '', position: 'a', values })
const tags = { options: [{ id: 'a', name: 'Home', color: 0 }, { id: 'b', name: 'Work', color: 1 }] }

describe('every column type', () => {
  const samples: Record<string, [unknown, unknown, unknown?]> = {
    status: ['todo', 'done'],
    date: ['2026-12-24', '2027-01-02'],
    checkbox: [false, true],
    number: [2, 10],
    tag: ['a', 'b', tags],
    text: ['apple', 'pear'],
    money: [{ amount: 2, currency: 'ILS' }, { amount: 10, currency: 'ILS' }],
    tags: [['a'], ['b'], tags],
    link: ['https://a.example', 'https://b.example'],
  }
  it.each(columnTypes.map((t) => [t.id, t] as const))('%s keeps its contract', (id, type) => {
    const [low, high, given] = samples[id]!
    const settings = given ?? type.defaultSettings
    expect(type.settings.safeParse(type.defaultSettings).success).toBe(true)
    expect(type.value(settings).safeParse(low).success).toBe(true)
    expect(type.value(settings).safeParse({ not: 'valid' }).success).toBe(false)
    expect(type.compare(low, high, settings)).toBeLessThan(0)
    expect(type.compare(high, low, settings)).toBeGreaterThan(0)
    expect(type.toText(low, settings)).not.toBe('')
    if (id !== 'date') expect(type.fromText(type.toText(high, settings), settings)).toEqual(high)
  })
})

it('writes values the way people read them', () => {
  expect(cellText(column('c', 'date'), '2026-12-27')).toBe('Sun 27 Dec')
  expect(cellText(column('c', 'number', { prefix: '×', suffix: '' }), 6)).toBe('×6')
  expect(cellText(column('c', 'number', { prefix: '', suffix: 'min' }), 90)).toBe('90 min')
  expect(findColumnType('number')!.fromText('', {})).toBeNull()
  expect(findColumnType('number')!.fromText('six', {})).toBeNull()
})

it('still shows values of a column type that was taken out', () => {
  expect(cellText(column('c', 'rating'), 5)).toBe('5')
  expect(cellText(column('c', 'rating'), 'great')).toBe('great')
})

it('colors an item by its status first, then its checkbox', () => {
  const both = [column('box', 'checkbox'), column('st', 'status')]
  expect(progressColumn(both)!.id).toBe('st')
  expect(itemProgress(both, item({ box: true, st: 'stuck' }))).toBe('stuck')
  expect(itemProgress([both[0]!], item({ box: true }))).toBe('done')
  expect(itemProgress([column('n', 'number')], item({ n: 3 }))).toBe('todo')
})

it('templates only use column types and settings that exist', () => {
  for (const t of templates) {
    for (const c of t.columns) {
      const type = findColumnType(c.type)
      expect(type, `${t.id}: ${c.type}`).toBeDefined()
      if (c.settings) expect(type!.settings.safeParse(c.settings).success, `${t.id}: ${c.name}`).toBe(true)
    }
  }
})
