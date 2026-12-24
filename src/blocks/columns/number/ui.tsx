import { EditableText } from '../../../web/ui/fields'
import type { CellProps, ColumnUI } from '../ui-contract'
import { number, type NumberSettings } from './logic'

const field = (box: string) =>
  function NumberField({ value, settings, label, onChange }: CellProps<number, NumberSettings>) {
    return (
      <EditableText
        inputMode="decimal"
        aria-label={label}
        placeholder="Empty"
        value={value === null ? '' : String(value)}
        onSave={(t) => {
          const next = number.fromText(t, settings)
          if (next !== null || t.trim() === '') onChange(next)
        }}
        className={`h-11 w-full min-w-20 px-3 ${box}`}
      />
    )
  }

export const numberUI: ColumnUI<number, NumberSettings> = { Cell: field(''), Editor: field('bg-ground') }
