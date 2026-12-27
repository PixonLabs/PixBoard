/** How much of each currency one US dollar buys. */
export type PerDollar = Record<string, number>

/** The amount in another currency, or null when there is no rate for it. */
export function convertAmount(amount: number, from: string, to: string, per: PerDollar): number | null {
  if (from === to) return amount
  // The dollar is 1 unless said otherwise: typed rates may be against another currency.
  const a = per[from] ?? (from === 'USD' ? 1 : undefined)
  const b = per[to] ?? (to === 'USD' ? 1 : undefined)
  return a && b ? (amount / a) * b : null
}
