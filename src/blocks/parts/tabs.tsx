/** An app's screens, as tabs. Nothing for a single one. */
export function Tabs({ screens, current, onPick }: { screens: { id: string; name: string }[]; current: string; onPick(id: string): void }) {
  if (screens.length < 2) return null
  return (
    <div role="group" aria-label="Screens" className="glass flex w-fit max-w-full flex-none flex-wrap gap-1 p-1">
      {screens.map((s) => (
        <button key={s.id} type="button" aria-pressed={s.id === current} onClick={() => onPick(s.id)} className="min-h-10 max-w-full flex-auto rounded-full px-4 py-1 font-medium aria-pressed:bg-ink aria-pressed:text-card">
          {s.name}
        </button>
      ))}
    </div>
  )
}
