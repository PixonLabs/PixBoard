import { z } from 'zod'
import type { ColumnLogic } from '../contract'

export const CURRENCIES = { ILS: '₪', USD: '$', EUR: '€', GBP: '£' } as const
export type Currency = keyof typeof CURRENCIES
const currency = z.enum(['ILS', 'USD', 'EUR', 'GBP'])
const value = z.strictObject({ amount: z.number().min(-1e12).max(1e12), currency })
export type Money = z.infer<typeof value>
const settings = z.object({ currency: currency.default('ILS') })
export type MoneySettings = z.infer<typeof settings>

export const formatMoney = (amount: number, c: Currency) => `${CURRENCIES[c]}${amount.toLocaleString('en-US', { maximumFractionDigits: 2 })}`

/** An amount keeps the currency it was entered in. */
export const money: ColumnLogic<Money, MoneySettings> = {
  id: 'money',
  name: 'Money',
  hint: 'Price, budget',
  settings,
  defaultSettings: { currency: 'ILS' },
  value: () => value,
  compare: (a, b) => a.currency.localeCompare(b.currency) || a.amount - b.amount,
  toText: (v) => formatMoney(v.amount, v.currency),
  fromText: (t, s) => {
    const text = t.trim().replaceAll(',', '')
    const found = (Object.keys(CURRENCIES) as Currency[]).find((c) => text.includes(CURRENCIES[c]))
    const number = found ? text.replace(CURRENCIES[found], '').trim() : text
    const amount = number === '' ? NaN : Number(number)
    return Number.isFinite(amount) ? { amount, currency: found ?? s.currency ?? 'ILS' } : null
  },
}
