import { useState } from 'react'
import type { Progress } from '../../../shared/types'
import { Popover } from '../../../web/ui/overlays'
import { PROGRESS_FILL } from '../../../web/ui/squares'
import type { CellProps, ColumnUI } from '../ui-contract'
import { STATUSES } from './logic'

const nameOf = (v: Progress) => STATUSES.find((s) => s.id === v)!.name

function Cell({ value, label, onChange }: CellProps<Progress>) {
  const [anchor, setAnchor] = useState<HTMLElement | null>(null)
  const now = value ?? 'todo'
  return (
    <>
      <button
        type="button"
        aria-label={`${label}: ${nameOf(now)}`}
        aria-haspopup="dialog"
        onClick={(e) => setAnchor(e.currentTarget)}
        className={`m-1 block h-9 w-[calc(100%-8px)] min-w-28 rounded-[5px] px-2.5 text-center font-medium ${PROGRESS_FILL[now]}`}
      >
        {nameOf(now)}
      </button>
      {anchor && (
        <Popover anchor={anchor} onClose={() => setAnchor(null)}>
          {STATUSES.map((s) => (
            <button
              key={s.id}
              type="button"
              onClick={() => {
                onChange(s.id)
                setAnchor(null)
              }}
              className={`h-10 flex-none rounded-[5px] text-center font-medium ${PROGRESS_FILL[s.id]}`}
            >
              {s.name}
            </button>
          ))}
        </Popover>
      )}
    </>
  )
}

function Editor({ value, label, onChange }: CellProps<Progress>) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-2">
      {STATUSES.map((s) => (
        <button
          key={s.id}
          type="button"
          aria-pressed={(value ?? 'todo') === s.id}
          onClick={() => onChange(s.id)}
          className={`h-11 rounded-[5px] px-3.5 font-medium aria-pressed:shadow-[0_0_0_2px_var(--card),0_0_0_4px_var(--ink)] ${PROGRESS_FILL[s.id]}`}
        >
          {s.name}
        </button>
      ))}
    </div>
  )
}

export const statusUI: ColumnUI<Progress, object> = { Cell, Editor, shownBySquare: true }
