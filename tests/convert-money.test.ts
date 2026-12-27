import { describe, expect, it } from 'vitest'
import { money } from '../src/blocks/columns/money/logic'
import { figures } from '../src/blocks/parts/data'
import { convertAmount } from '../src/shared/convert'
import { setRates } from '../src/shared/rates'

const column = (settings: object) => ({ id: 'c', type: 'money', name: 'Cost', position: 'a0', settings })
const items = [['ILS', 370], ['USD', 50], ['XAU', 1]].map(([currency, amount], n) => ({ id: `${n}`, groupId: 'g', name: 'x', notes: '', position: 'a0', values: { c: { amount, currency } } }))

describe('money in another currency', () => {
  it('converts through the dollar, and says when there is no rate', () => {
    expect(convertAmount(370, 'ILS', 'USD', { ILS: 3.7 })).toBe(100)
    expect(convertAmount(10, 'USD', 'ILS', { ILS: 2, USD: 0.5 })).toBe(40)
    expect(convertAmount(1, 'ILS', 'EUR', { ILS: 3.7 })).toBeNull()
  })

  it('adds into the column’s currency only when the column converts, with typed rates first', () => {
    setRates({ date: 0, got: Date.now(), per: { USD: 1, ILS: 3.7 } })
    expect(figures(items, 'sum', column({ currency: 'USD' }))).toEqual([['ILS', 370], ['USD', 50], ['XAU', 1]])
    // What has no rate stays beside the rest.
    expect(figures(items, 'sum', column({ currency: 'USD', convert: true }))).toEqual([['USD', 150], ['XAU', 1]])
    expect(figures(items, 'sum', column({ currency: 'ILS', convert: true, custom: { ILS: 2 } }))[0]).toEqual(['ILS', 470])
    expect(money.settings.parse({ currency: 'USD', convert: true, custom: { ILS: 2 } })).toMatchObject({ custom: { ILS: 2 } })
  })
})
