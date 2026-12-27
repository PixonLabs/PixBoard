// The ready-made currency converter: the currency totals show in, and live or typed rates. An app has one only where the person asked for it.
import { useState } from 'react'
import { rateOf, type Custom } from '../../../shared/rates'
import { Panel } from '../../../web/ui/overlays'
import { currencies, currencySign, type MoneySettings } from './logic'
import { useRates } from './rates'

const choice = 'h-11 min-w-14 flex-1 rounded-xl border border-line px-2 font-semibold aria-pressed:border-accent aria-pressed:bg-accent aria-pressed:text-on-accent'
const round = (n: number) => String(Number(n.toPrecision(6)))

export function Converter({ settings, used, onChange }: { settings: MoneySettings; /** The currencies the items have. */ used: string[]; onChange(next: MoneySettings): void }) {
  const [open, setOpen] = useState(false)
  const live = useRates(true)
  const shown = settings.currency
  const custom = settings.custom
  // The ones at hand: what totals show in, what the items have, then the common ones.
  const near = [...new Set([shown, ...used, ...currencies().slice(0, 4)])].slice(0, 6)
  const base = rateOf(shown, custom) ?? 1

  const type = (code: string, text: string) => {
    const n = Number(text.replace(',', '.'))
    if (n > 0 && n * base <= 1e12) onChange({ ...settings, custom: { ...custom, [shown]: base, [code]: n * base } })
  }
  const toCustom = () => {
    const from = Object.fromEntries(near.flatMap((c) => (rateOf(c) ? [[c, rateOf(c)!]] : []))) as Custom
    onChange({ ...settings, custom: { ...from, ...custom } })
  }

  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className="flex h-11 flex-none items-center gap-2 self-start rounded-full border border-line px-5 font-semibold">
        Currency: {shown}
      </button>
      {open && (
        <Panel label="Currency" onClose={() => setOpen(false)} head={<h2 className="text-xl font-semibold">Currency</h2>}>
          <p className="text-soft">Totals are converted to {shown}. Each price keeps its own currency.</p>
          <div role="group" aria-label="Show totals in" className="flex flex-wrap gap-2">
            {near.map((c) => (
              <button key={c} type="button" aria-label={c} aria-pressed={c === shown} onClick={() => onChange({ ...settings, currency: c })} className={choice}>
                {currencySign(c)}
              </button>
            ))}
            <select aria-label="Another currency" value="" onChange={(e) => e.target.value && onChange({ ...settings, currency: e.target.value })} className="h-11 rounded-xl border border-line bg-card px-2">
              <option value="">More…</option>
              {currencies().map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          </div>
          <div className="flex items-center gap-2">
            <span className="flex-1 font-semibold">Exchange rates</span>
            <button type="button" aria-pressed={!custom} onClick={() => onChange({ ...settings, custom: undefined })} className={`${choice} flex-none`}>
              Live
            </button>
            <button type="button" aria-pressed={Boolean(custom)} onClick={toCustom} className={`${choice} flex-none`}>
              Custom
            </button>
          </div>
          {near
            .filter((c) => c !== shown)
            .map((c) => {
              const rate = rateOf(c, custom)
              const value = rate ? round(rate / base) : ''
              return (
                <label key={c} className="flex items-center gap-3">
                  <span dir="ltr" className="w-16 flex-none text-soft">
                    1 {currencySign(shown)} =
                  </span>
                  <input
                    // Read again when the rate or the mode changes.
                    key={`${shown}-${value}-${Boolean(custom)}`}
                    aria-label={`1 ${shown} in ${c}`}
                    inputMode="decimal"
                    readOnly={!custom}
                    defaultValue={value}
                    placeholder="No rate"
                    onBlur={(e) => e.target.value !== value && type(c, e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
                    className="h-11 min-w-0 flex-1 rounded-xl bg-ink/8 px-3 read-only:text-soft"
                  />
                  <span className="w-10 flex-none">{currencySign(c)}</span>
                </label>
              )
            })}
          <p className="text-sm text-soft">
            {custom ? 'Using the rates you typed.' : live ? `Updated ${new Date(live.date).toLocaleString('en-GB', { dateStyle: 'short', timeStyle: 'short' })}` : 'No exchange rates yet. Connect to the internet once, or type your own.'}
          </p>
        </Panel>
      )}
    </>
  )
}
