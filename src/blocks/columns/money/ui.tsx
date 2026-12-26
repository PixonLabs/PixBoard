import { EditableText } from '../../../web/ui/fields'
import type { CellProps, ColumnUI } from '../ui-contract'
import { money, type Money, type MoneySettings } from './logic'

const field = (box: string) =>
  function MoneyField({ value, settings, label, onChange }: CellProps<Money, MoneySettings>) {
    return (
      <EditableText
        aria-label={label}
        placeholder="Empty"
        value={value === null ? '' : money.toText(value, settings)}
        onSave={(t) => {
          const next = money.fromText(t, settings)
          if (next !== null || t.trim() === '') onChange(next)
        }}
        className={`h-11 w-full min-w-20 px-3 ${box}`}
      />
    )
  }

export const moneyUI: ColumnUI<Money, MoneySettings> = { Cell: field(''), Editor: field('bg-ground') }
