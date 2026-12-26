import { useState } from 'react'
import { AddLine, EditableText } from '../../../web/ui/fields'
import { Popover } from '../../../web/ui/overlays'
import { TAG_FILL as FILL } from '../../../web/ui/tag-colors'
import { TAG_COLORS } from '../contract'
import type { CellProps, ColumnUI } from '../ui-contract'
import { ends, level, type LevelSettings, type LevelType, type LevelValue } from './logic'

type Props = CellProps<LevelValue, LevelSettings>

const typeOf = (s: LevelSettings, id: string | undefined) => s.options.find((o) => o.id === id)

/** Picks a type. The parent stays only while the new type goes into the same one. */
const picked = (s: LevelSettings, value: LevelValue | null, type: LevelType): LevelValue => ({
  type: type.id,
  ...(value?.parent && typeOf(s, value.type)?.inside === type.inside && { parent: value.parent }),
})

/** What stands after the type: the parent, or that it has none. */
function where(s: LevelSettings, value: LevelValue | null, parent: string | undefined) {
  const into = typeOf(s, typeOf(s, value?.type)?.inside)
  return parent ?? (into ? `No ${into.name.toLowerCase()}` : undefined)
}

function Cell(props: Props) {
  const { value, settings, label, parent } = props
  const [anchor, setAnchor] = useState<HTMLElement | null>(null)
  const now = typeOf(settings, value?.type)
  const after = where(settings, value, parent)
  return (
    <>
      <button
        type="button"
        aria-label={`${label}: ${now ? [now.name, after].filter(Boolean).join(', ') : 'empty'}`}
        aria-haspopup="dialog"
        onClick={(e) => setAnchor(e.currentTarget)}
        className="m-1 flex h-9 w-[calc(100%-8px)] min-w-28 items-center justify-center gap-2 rounded-[5px] px-1 font-medium"
      >
        {now ? <span className={`max-w-full truncate rounded-[5px] px-2.5 py-1 ${FILL[now.color]}`}>{now.name}</span> : <span className="text-soft">Choose</span>}
        {after && (
          <span dir="auto" className="min-w-0 truncate text-sm font-normal text-soft">
            {after}
          </span>
        )}
      </button>
      {anchor && (
        <Popover anchor={anchor} onClose={() => setAnchor(null)}>
          <Editor {...props} />
        </Popover>
      )}
    </>
  )
}

function Editor({ value, settings, label, onChange, onSettings, ofType }: Props) {
  const now = typeOf(settings, value?.type)
  const into = typeOf(settings, now?.inside)
  const parents = into ? ofType(into.id) : []
  const change = (id: string, next: Partial<LevelType>) => onSettings({ ...settings, options: settings.options.map((o) => (o.id === id ? { ...o, ...next } : o)) })
  const add = (name: string) => {
    const known = level.fromText(name, settings)
    if (known) return onChange(picked(settings, value, typeOf(settings, known.type)!))
    const option = { id: crypto.randomUUID(), name: name.slice(0, 60), color: settings.options.length % TAG_COLORS }
    onSettings({ ...settings, options: [...settings.options, option] })
    onChange({ type: option.id })
  }
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-2">
      {settings.options.map((o) => (
        <button
          key={o.id}
          type="button"
          aria-pressed={o.id === value?.type}
          onClick={() => onChange(o.id === value?.type ? null : picked(settings, value, o))}
          className={`h-11 max-w-full truncate rounded-[5px] px-3.5 font-medium aria-pressed:shadow-[0_0_0_2px_var(--card),0_0_0_4px_var(--ink)] ${FILL[o.color]}`}
        >
          {o.name}
        </button>
      ))}
      <div className="flex w-full">
        <AddLine label="New type" placeholder="Add a type" className="h-11 bg-ground px-3" onAdd={add} />
      </div>
      {into && (
        <label className="flex w-full flex-col gap-1.5">
          <span dir="auto" className="text-sm text-soft">
            Inside which {into.name.toLowerCase()}
          </span>
          <select
            dir="auto"
            value={parents.some((p) => p.id === value!.parent) ? value!.parent : ''}
            onChange={(e) => onChange({ type: value!.type, ...(e.target.value && { parent: e.target.value }) })}
            className="h-11 w-full rounded bg-ground px-3"
          >
            <option value="">No {into.name.toLowerCase()}</option>
            {parents.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </select>
        </label>
      )}
      {settings.options.length > 0 && (
        <details className="w-full">
          <summary className="cursor-pointer py-3 text-sm text-soft">Change types</summary>
          <div className="flex flex-col gap-3">
            {settings.options.map((o) => (
              <div key={o.id} className="flex flex-col gap-1.5">
                <EditableText aria-label={`Name of type ${o.name}`} maxLength={60} value={o.name} onSave={(t) => t.trim() && change(o.id, { name: t.trim() })} className="h-11 bg-ground px-3 font-medium" />
                <label className="flex items-center gap-2">
                  <span className="flex-none text-sm text-soft">goes inside</span>
                  <select dir="auto" aria-label={`${o.name} goes inside`} value={o.inside ?? ''} onChange={(e) => change(o.id, { inside: e.target.value || undefined })} className="h-11 min-w-0 flex-1 rounded bg-ground px-2">
                    <option value="">Nothing</option>
                    {settings.options
                      // Never one that would make a circle.
                      .filter((t) => t.id !== o.id && ends(settings.options.map((x) => (x.id === o.id ? { ...x, inside: t.id } : x)), { ...o, inside: t.id }))
                      .map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.name}
                        </option>
                      ))}
                  </select>
                </label>
              </div>
            ))}
            <label className="flex min-h-11 items-center gap-3">
              <input type="checkbox" checked={settings.follow ?? false} onChange={(e) => onSettings({ ...settings, follow: e.target.checked })} className="size-5 flex-none accent-mark" />
              <span className="text-sm">Status follows: moving one moves everything inside it, and a parent moves when everything inside it agrees</span>
            </label>
          </div>
        </details>
      )}
    </div>
  )
}

function Badge({ value, settings, parent }: { value: LevelValue; settings: LevelSettings; parent?: string }) {
  const now = typeOf(settings, value.type)
  const after = where(settings, value, parent)
  if (!now) return null
  return (
    <span className="flex max-w-full flex-wrap items-center gap-1.5">
      <span className={`max-w-full truncate rounded px-2 py-[3px] text-[13px] font-medium ${FILL[now.color]}`}>{now.name}</span>
      {after && (
        <span dir="auto" className="min-w-0 truncate text-sm text-soft">
          {after}
        </span>
      )}
    </span>
  )
}

export const levelUI: ColumnUI<LevelValue, LevelSettings> = { Cell, Editor, Badge }
