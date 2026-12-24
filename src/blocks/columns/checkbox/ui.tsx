import { Check } from '../../../web/ui/icons'
import type { CellProps, ColumnUI } from '../ui-contract'

function Box({ value, label, onChange }: CellProps<boolean>) {
  return (
    <button type="button" role="checkbox" aria-checked={Boolean(value)} aria-label={label} onClick={() => onChange(!value)} className="grid size-11 place-items-center">
      <span className={`grid size-[22px] place-items-center rounded-[5px] ${value ? 'bg-done text-on-done' : 'shadow-[inset_0_0_0_2px_var(--soft)]'}`}>
        {value && <Check size={16} />}
      </span>
    </button>
  )
}

export const checkboxUI: ColumnUI<boolean, object> = { Cell: Box, Editor: Box, shownBySquare: true }
