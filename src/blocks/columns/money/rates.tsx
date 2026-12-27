import { useEffect, useSyncExternalStore } from 'react'
import { loadRates, onRates, RATES_CREDIT, rates, type Rates } from '../../../shared/rates'
import type { Column } from '../../../shared/types'
import { converts } from './logic'

/** The rates, fetched when something here wants them. */
export function useRates(wanted: boolean): Rates | null {
  const now = useSyncExternalStore(onRates, rates)
  useEffect(() => {
    // Not in a page's frame: it has no network and is sent the rates.
    if (!wanted || window.parent !== window) return
    const load = () => void loadRates()
    load()
    addEventListener('online', load)
    return () => removeEventListener('online', load)
  }, [wanted])
  return now
}

/** Under converted money: how old the rates are, and whose they are. */
export function RatesNote({ columns, used }: { columns: Column[]; /** An app's own code converts. */ used?: boolean }) {
  const wanted = used || columns.some(converts)
  const now = useRates(wanted)
  if (!wanted) return null
  return (
    <p className="flex-none text-xs text-soft">
      {columns.some((c) => (c.settings as { custom?: unknown }).custom) ? 'Converted with your own rates.' : now ? `Converted with rates from ${new Date(now.date).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}.` : 'No exchange rates yet. Amounts convert after PixBoard connects to the internet once.'}{' '}
      <a href={RATES_CREDIT.href} target="_blank" rel="noreferrer" className="underline">
        {RATES_CREDIT.text}
      </a>
    </p>
  )
}
