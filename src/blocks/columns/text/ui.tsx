import { EditableText } from '../../../web/ui/fields'
import type { CellProps, ColumnUI } from '../ui-contract'

const field = (box: string) =>
  function TextField({ value, label, onChange }: CellProps<string>) {
    return (
      <EditableText aria-label={label} placeholder="Empty" maxLength={1000} value={value ?? ''} onSave={(t) => onChange(t.trim() || null)} className={`h-11 w-full min-w-32 px-3 ${box}`} />
    )
  }

export const textUI: ColumnUI<string, object> = { Cell: field(''), Editor: field('bg-ground') }
