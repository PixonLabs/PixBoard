import { AddLine } from '../../../web/ui/fields'
import { TAG_FILL } from '../../../web/ui/tag-colors'
import { TAG_COLORS, type OptionList } from '../contract'
import type { CellProps, ColumnUI } from '../ui-contract'
import { tags } from './logic'

type Props = CellProps<string[], OptionList>

function Editor({ value, settings, label, onChange, onSettings }: Props) {
  const chosen = value ?? []
  const set = (next: string[]) => onChange(next.length ? next : null)
  const add = (name: string) => {
    const known = tags.fromText(name, settings)?.[0]
    const option = { id: crypto.randomUUID(), name: name.slice(0, 60), color: settings.options.length % TAG_COLORS }
    if (!known) onSettings({ options: [...settings.options, option] })
    const id = known ?? option.id
    if (!chosen.includes(id)) set([...chosen, id])
  }
  return (
    <div role="group" aria-label={label} className="flex min-w-40 flex-wrap items-center gap-2">
      {settings.options.map((o) => (
        <button
          key={o.id}
          type="button"
          aria-pressed={chosen.includes(o.id)}
          onClick={() => set(chosen.includes(o.id) ? chosen.filter((x) => x !== o.id) : [...chosen, o.id])}
          className={`h-11 max-w-full truncate rounded-[5px] px-3.5 font-medium opacity-45 aria-pressed:opacity-100 ${TAG_FILL[o.color]}`}
        >
          {o.name}
        </button>
      ))}
      <div className="flex w-full">
        <AddLine label="New option" placeholder="Add an option" className="h-11 bg-ground px-3" onAdd={add} />
      </div>
    </div>
  )
}

function Badge({ value, settings }: { value: string[]; settings: OptionList }) {
  return (
    <>
      {settings.options.filter((o) => value.includes(o.id)).map((o) => (
        <span key={o.id} className={`max-w-full truncate rounded px-2 py-[3px] text-[13px] font-medium ${TAG_FILL[o.color]}`}>
          {o.name}
        </span>
      ))}
    </>
  )
}

export const tagsUI: ColumnUI<string[], OptionList> = { Cell: (p) => <span className="block px-2 py-1"><Editor {...p} /></span>, Editor, Badge }
