import { z } from 'zod'
import type { ColumnLogic } from '../contract'

const CODES = new Set(Intl.supportedValuesOf('currency'))
const currency = z.string().refine((c) => CODES.has(c), 'Not a currency code, such as USD')

// The platform has no way from a country to its money, so here it is. A country not listed gets dollars.
const REGIONS =
  'EUR:AT,BE,CY,DE,EE,ES,FI,FR,GR,HR,IE,IT,LT,LU,LV,MT,NL,PT,SI,SK,BG AED:AE ARS:AR AUD:AU BDT:BD BRL:BR CAD:CA CHF:CH CLP:CL CNY:CN COP:CO CZK:CZ DKK:DK EGP:EG GBP:GB HKD:HK HUF:HU IDR:ID ILS:IL INR:IN JOD:JO JPY:JP KES:KE KRW:KR MAD:MA MXN:MX MYR:MY NGN:NG NOK:NO NZD:NZ PEN:PE PHP:PH PKR:PK PLN:PL RON:RO RSD:RS RUB:RU SAR:SA SEK:SE SGD:SG THB:TH TRY:TR TWD:TW UAH:UA VND:VN ZAR:ZA'

/** The money of the device's region. */
export function localCurrency(language = globalThis.navigator?.language): string {
  const region = language ? new Intl.Locale(language).maximize().region : undefined
  return REGIONS.split(' ').find((g) => g.slice(4).split(',').includes(region ?? ''))?.slice(0, 3) ?? 'USD'
}

const value = z.strictObject({ amount: z.number().min(-1e12).max(1e12), currency })
export type Money = z.infer<typeof value>
// With `convert`, a picker sits beside each amount and totals are shown in the column's currency.
const settings = z.object({ currency: currency.default(() => localCurrency()), convert: z.boolean().optional(), custom: z.record(currency, z.number().positive().max(1e12)).optional() })
export type MoneySettings = z.infer<typeof settings>

const format = (c: string, amount: number, display: 'symbol' | 'narrowSymbol' = 'symbol') =>
  new Intl.NumberFormat('en-US', { style: 'currency', currency: c, currencyDisplay: display, minimumFractionDigits: 0, maximumFractionDigits: 2 }).format(amount)
export const formatMoney = (amount: number, c: string) => format(c, amount)

export const converts = (column: { type: string; settings: unknown }) => column.type === 'money' && (column.settings as Partial<MoneySettings>).convert === true

/** Every currency code, the likely ones first. */
export const currencies = (...first: string[]): string[] => [...new Set([...first, localCurrency(), 'USD', 'EUR', 'GBP', 'ILS', ...CODES])]

const sign = (c: string, display?: 'narrowSymbol') => format(c, 0, display).replace(/[\d\s]/g, '')
export const currencySign = (c: string) => sign(c, 'narrowSymbol')
let signs: Map<string, string> | undefined
/** The currency a sign or a code stands for. A sign shared by several, such as $, means the column's own when it can. */
function named(word: string, own: string): string | undefined {
  if (CODES.has(word.toUpperCase())) return word.toUpperCase()
  if (word === sign(own) || word === sign(own, 'narrowSymbol')) return own
  signs ??= new Map([...CODES].map((c) => [sign(c), c]))
  return signs.get(word)
}

/** An amount keeps the currency it was entered in. */
export const money: ColumnLogic<Money, MoneySettings> = {
  id: 'money',
  name: 'Money',
  hint: 'Price, budget',
  settings,
  get defaultSettings() {
    return { currency: localCurrency() }
  },
  value: () => value,
  compare: (a, b) => a.currency.localeCompare(b.currency) || a.amount - b.amount,
  toText: (v) => formatMoney(v.amount, v.currency),
  sample: (s, n) => ({ amount: (n + 1) * 25, currency: s.currency ?? localCurrency() }),
  fromText: (t, s) => {
    const text = t.trim().replaceAll(',', '')
    const digits = /(\d+(\.\d*)?|\.\d+)/.exec(text)?.[0]
    if (!digits) return null
    const around = text.replace(digits, '').replace(/\s/g, '')
    const word = around.replace('-', '')
    const own = s.currency ?? localCurrency()
    const found = word ? named(word, own) : own
    return found ? { amount: around.includes('-') ? -Number(digits) : Number(digits), currency: found } : null
  },
}
