import { useState } from 'react'
import { AddLine } from '../../../web/ui/fields'
import { Popover } from '../../../web/ui/overlays'
import type { CellProps, ColumnUI } from '../ui-contract'
import { TAG_COLORS, tag, type TagSettings } from './logic'

const FILL = ['bg-tag-0 text-on-tag-0', 'bg-tag-1 text-on-tag-1', 'bg-tag-2 text-on-tag-2', 'bg-tag-3 text-on-tag-3', 'bg-tag-4 text-on-tag-4']
type Props = CellProps<string, TagSettings>

/** Picks an option, or makes a new one and picks it. */
function useTag({ settings, onChange, onSettings }: Props) {
  return (name: string) => {
    const known = tag.fromText(name, settings)
    if (known) return onChange(known)
    const option = { id: crypto.randomUUID(), name: name.slice(0, 60), color: settings.options.length % TAG_COLORS }
    onSettings({ options: [...settings.options, option] })
    onChange(option.id)
  }
}

function Cell(props: Props) {
  const { value, settings, label, onChange } = props
  const [anchor, setAnchor] = useState<HTMLElement | null>(null)
  const pickByName = useTag(props)
  const now = settings.options.find((o) => o.id === value)
  const close = () => setAnchor(null)
  return (
    <>
      <button
        type="button"
        aria-label={`${label}: ${now?.name ?? 'empty'}`}
        aria-haspopup="dialog"
        onClick={(e) => setAnchor(e.currentTarget)}
        className={`m-1 block h-9 w-[calc(100%-8px)] min-w-28 truncate rounded-[5px] px-2.5 text-center font-medium ${now ? FILL[now.color] : 'text-soft'}`}
      >
        {now?.name ?? 'Choose'}
      </button>
      {anchor && (
        <Popover anchor={anchor} onClose={close}>
          {settings.options.map((o) => (
            <button
              key={o.id}
              type="button"
              onClick={() => {
                onChange(o.id === value ? null : o.id)
                close()
              }}
              className={`h-10 flex-none truncate rounded-[5px] px-2.5 text-center font-medium ${FILL[o.color]}`}
            >
              {o.name}
            </button>
          ))}
          <AddLine
            label="New option"
            placeholder="Add an option"
            className="h-10 px-2.5"
            onAdd={(name) => {
              pickByName(name)
              close()
            }}
          />
        </Popover>
      )}
    </>
  )
}

function Editor(props: Props) {
  const { value, settings, label, onChange } = props
  const pickByName = useTag(props)
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-2">
      {settings.options.map((o) => (
        <button
          key={o.id}
          type="button"
          aria-pressed={o.id === value}
          onClick={() => onChange(o.id === value ? null : o.id)}
          className={`h-11 max-w-full truncate rounded-[5px] px-3.5 font-medium aria-pressed:shadow-[0_0_0_2px_var(--card),0_0_0_4px_var(--ink)] ${FILL[o.color]}`}
        >
          {o.name}
        </button>
      ))}
      <div className="flex w-full">
        <AddLine label="New option" placeholder="Add an option" className="h-11 bg-ground px-3" onAdd={pickByName} />
      </div>
    </div>
  )
}

function Badge({ value, settings }: { value: string; settings: TagSettings }) {
  const now = settings.options.find((o) => o.id === value)
  return now ? <span className={`max-w-full truncate rounded px-2 py-[3px] text-[13px] font-medium ${FILL[now.color]}`}>{now.name}</span> : null
}

export const tagUI: ColumnUI<string, TagSettings> = { Cell, Editor, Badge }
