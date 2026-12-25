import type { Progress } from '../../shared/types'
import { Check } from './icons'

export const PROGRESS_NAMES: Record<Progress, string> = { todo: 'To do', doing: 'Working', stuck: 'Stuck', done: 'Done' }
export const PROGRESS_FILL: Record<Progress, string> = {
  todo: 'bg-todo text-on-todo',
  doing: 'bg-doing text-on-doing',
  stuck: 'bg-stuck text-on-stuck',
  done: 'bg-done text-on-done',
}
/** One square per item: the whole board at a glance. */
export function Squares({ states, size, max = 200 }: { states: Progress[]; size: number; max?: number }) {
  const gap = size > 12 ? 4 : 2
  return (
    <span aria-hidden className="flex flex-wrap" style={{ gap }}>
      {states.slice(0, max).map((s, i) => (
        <span key={i} className={PROGRESS_FILL[s]} style={{ width: size, height: size, borderRadius: Math.max(2, size / 6) }} />
      ))}
    </span>
  )
}

/** An item's own square. Tapping it moves the item along. */
export function SquareButton({ state, name, size = 24, onTap }: { state: Progress; name: string; size?: number; onTap?: () => void }) {
  return (
    <button
      type="button"
      onClick={onTap}
      disabled={!onTap}
      aria-label={`${name}: ${PROGRESS_NAMES[state]}${onTap ? '. Change' : ''}`}
      className="grid size-11 flex-none place-items-center"
    >
      <span
        className={`grid place-items-center rounded-[5px] ${state === 'todo' ? 'shadow-[inset_0_0_0_2px_var(--soft)]' : PROGRESS_FILL[state]}`}
        style={{ width: size, height: size }}
      >
        {state === 'done' && <Check size={16} />}
      </span>
    </button>
  )
}

export const progressText = (states: Progress[]) =>
  states.length ? `${states.filter((s) => s === 'done').length} of ${states.length} done` : 'No items yet'
