// Exchange rates, for money shown in one currency. The app fetches them and keeps the last ones for offline; a page's frame gets a copy.
// Source: ExchangeRate-API's open access (free, no key, updated daily). Its terms ask for the credit where rates show.

import { convertAmount } from './convert'
import { RATES_HOST } from './csp'

export interface Rates {
  /** When the source last updated them, in milliseconds. */
  date: number
  /** How much of each currency one US dollar buys. */
  per: Record<string, number>
  /** When this device fetched them. */
  got: number
}

export const RATES_CREDIT = { text: 'Rates By Exchange Rate API', href: 'https://www.exchangerate-api.com' }
const KEY = 'rates'
const FRESH = 12 * 3600_000
const RETRY = 60_000

function kept(): Rates | null {
  try {
    return JSON.parse(globalThis.localStorage?.getItem(KEY) ?? 'null') as Rates | null
  } catch {
    // A page's frame has no storage.
    return null
  }
}

let now: Rates | null = kept()
const told = new Set<() => void>()
export const rates = () => now
export const onRates = (tell: () => void) => (told.add(tell), () => void told.delete(tell))
export function setRates(next: Rates | null) {
  now = next
  told.forEach((tell) => tell())
}

/** Rates a person typed, per US dollar like the live ones. They win over those. */
export type Custom = Record<string, number>

export const rateOf = (code: string, custom?: Custom): number | undefined => custom?.[code] ?? now?.per[code] ?? (code === 'USD' ? 1 : undefined)

/** The amount in another currency at the rates this device has. */
export const convert = (amount: number, from: string, to: string, custom?: Custom): number | null => convertAmount(amount, from, to, { ...now?.per, ...custom })

let tried = 0
/** Fetches new rates when the kept ones are old. Nothing about the person or the board is sent. */
export async function loadRates(): Promise<void> {
  const time = Date.now()
  if ((now && time - now.got < FRESH) || time - tried < RETRY) return
  tried = time
  try {
    const said = (await (await fetch(`${RATES_HOST}/v6/latest/USD`)).json()) as { result?: string; time_last_update_unix?: number; rates?: Record<string, number> }
    if (said.result !== 'success' || !said.rates) return
    const next = { date: (said.time_last_update_unix ?? time / 1000) * 1000, per: said.rates, got: time }
    setRates(next)
    globalThis.localStorage?.setItem(KEY, JSON.stringify(next))
  } catch {
    // Offline: the last ones stay.
  }
}
