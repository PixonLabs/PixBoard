import { describe, expect, it } from 'vitest'
import { choicesOf, matching } from '../src/web/ui/search-select'

const option = (text: string, value = text) => ({ value, text, disabled: false })

describe('searching a long list', () => {
  it('finds a currency by its code or its name, and leaves out the placeholder', () => {
    const all = choicesOf([option('More…', ''), option('USD'), option('ILS'), option('EUR')])
    expect(all.map((c) => c.value)).toEqual(['USD', 'ILS', 'EUR'])
    expect(matching(all, 'shekel').map((c) => c.value)).toEqual(['ILS'])
    expect(matching(all, 'eu').map((c) => c.value)).toEqual(['EUR'])
    expect(matching(all, 'zzz')).toEqual([])
  })

  it('takes any other list as it is', () => {
    expect(choicesOf([option('All'), option('New York')]).map((c) => c.hint)).toEqual(['', ''])
  })
})
