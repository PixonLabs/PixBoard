import { useState } from 'react'
import { convert } from '../../../shared/rates'
import { EditableText } from '../../../web/ui/fields'
import type { CellProps, ColumnUI } from '../ui-contract'
import { currencies, formatMoney, money, type Money, type MoneySettings } from './logic'
import { useRates } from './rates'

const field = (box: string) =>
  function MoneyField({ value, settings, label, onChange }: CellProps<Money, MoneySettings>) {
    const [picked, setPicked] = useState<string>()
    useRates(settings.convert === true)
    // With a picker, a bare number is in the currency that is picked.
    const currency = settings.convert ? (value?.currency ?? picked ?? settings.currency) : settings.currency
    const input = (
      <EditableText
        aria-label={label}
        placeholder="Empty"
        value={value === null ? '' : money.toText(value, settings)}
        onSave={(t) => {
          const next = money.fromText(t, { ...settings, currency })
          if (next !== null || t.trim() === '') onChange(next)
        }}
        className={`h-11 w-full min-w-20 px-3 ${box}`}
      />
    )
    if (!settings.convert) return input
    const other = value && value.currency !== settings.currency ? convert(value.amount, value.currency, settings.currency, settings.custom) : null
    return (
      <div className="flex flex-col">
        <div className="flex items-center gap-1">
          {input}
          <select
            aria-label={`Currency of ${label}`}
            value={currency}
            onChange={(e) => (value ? onChange({ amount: value.amount, currency: e.target.value }) : setPicked(e.target.value))}
            className={`h-11 flex-none rounded px-1 ${box}`}
          >
            {currencies(settings.currency, currency).map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        </div>
        {other !== null && <span className="px-3 text-sm text-soft">≈ {formatMoney(other, settings.currency)}</span>}
      </div>
    )
  }

export const moneyUI: ColumnUI<Money, MoneySettings> = { Cell: field(''), Editor: field('bg-ground') }
