import type { CellProps, ColumnUI } from '../ui-contract'
import { date } from './logic'

const field = (box: string) =>
  function DateField({ value, settings, label, onChange }: CellProps<string>) {
    return (
      <label className={`date-field relative flex h-11 min-w-28 items-center rounded px-3 whitespace-nowrap ${box} ${value ? '' : 'text-soft'}`}>
        {value ? date.toText(value, settings) : 'No date'}
        <input
          type="date"
          aria-label={label}
          value={value ?? ''}
          // A half-typed year is a valid date to the browser, so wait for a real one.
          onChange={(e) => (e.target.value === '' ? onChange(null) : e.target.value >= '1900' && onChange(e.target.value))}
        />
      </label>
    )
  }

export const dateUI: ColumnUI<string, object> = { Cell: field(''), Editor: field('bg-ground') }
