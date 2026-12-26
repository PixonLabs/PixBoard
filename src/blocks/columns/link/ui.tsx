import { EditableText } from '../../../web/ui/fields'
import type { CellProps, ColumnUI } from '../ui-contract'
import { link } from './logic'

const field = (box: string) =>
  function LinkField({ value, settings, label, onChange }: CellProps<string>) {
    return (
      <span className="flex min-w-40 items-center gap-1">
        <EditableText
          aria-label={label}
          placeholder="Empty"
          inputMode="url"
          value={value ?? ''}
          onSave={(t) => {
            const next = link.fromText(t, settings)
            if (next !== null || t.trim() === '') onChange(next)
          }}
          className={`h-11 w-full min-w-0 px-3 ${box}`}
        />
        {value && (
          <a href={value} target="_blank" rel="noreferrer" title={value} className="flex h-11 flex-none items-center px-2 font-semibold underline">
            Open
          </a>
        )}
      </span>
    )
  }

export const linkUI: ColumnUI<string, object> = { Cell: field(''), Editor: field('bg-ground') }
