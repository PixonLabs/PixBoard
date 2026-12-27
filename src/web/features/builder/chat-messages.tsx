import { Check, Copy, Edit, Reply, Retry, ThumbDown, ThumbUp, Trash } from '../../ui/icons'
import type { Said, Step } from './use-draft'

/** What the request did, folded away. */
export function Steps({ steps, title }: { steps: Step[]; title: string }) {
  return (
    <details
      className="w-full text-sm text-soft tabular-nums"
      onToggle={(e) => {
        if (e.currentTarget.open) e.currentTarget.scrollIntoView({ block: 'nearest' })
      }}
    >
      <summary className="min-h-9 cursor-pointer content-center">{title}</summary>
      <ol className="flex flex-col gap-1 pb-1">
        {steps.map((s, i) => (
          <li key={i} className="flex gap-2">
            <span className="w-12 flex-none whitespace-nowrap tabular-nums">{s.at} s</span>
            <span dir="auto" className="min-w-0 wrap-anywhere">
              {s.text}
            </span>
          </li>
        ))}
      </ol>
    </details>
  )
}

function Step({ n, title, note, done }: { n: number; title: string; note?: string; done: boolean }) {
  return (
    <li className="flex items-start gap-3">
      <span aria-hidden className={`grid size-8 flex-none place-items-center rounded-full text-sm font-bold ${done ? 'bg-done text-on-done' : note ? 'bg-accent text-on-accent' : 'bg-ink/8'}`}>
        {done ? <Check size={16} /> : n}
      </span>
      <span className="min-w-0">
        <span className="block font-semibold">{title}</span>
        {note && <span className="block text-sm text-soft wrap-anywhere">{note}</span>}
      </span>
    </li>
  )
}

/** The steps of an answer. Functions show only when some are written. They are done once the page step starts, the page only with the whole answer. */
export function AnswerSteps({ data, functions, page, done }: { data?: string; functions?: string; page?: string; done?: boolean }) {
  return (
    <ol aria-label="Steps of the answer" className="mb-2 flex w-full flex-col gap-3 rounded-2xl border border-line p-3">
      <Step n={1} title="Data" note={data ?? 'Working out the table…'} done={data !== undefined} />
      {functions !== undefined && <Step n={2} title="Functions" note={functions} done={Boolean(done || page || /written/.test(functions))} />}
      <Step n={functions === undefined ? 2 : 3} title="Page" note={page} done={Boolean(done)} />
    </ol>
  )
}

export interface ChatActions {
  reply(at: number): void
  copy(at: number): void
  edit(at: number): void
  again(at: number): void
  remove(at: number): void
  undo(at: number): void
  good(at: number): void
  bad(at: number): void
}

/** The conversation, with what can be done to each message under it. */
export function ChatMessages({ chat, working, on }: { chat: Said[]; working: boolean; on: ChatActions }) {
  const undoable = chat.map((m) => Boolean(m.before)).lastIndexOf(true)
  const lastUser = chat.map((m) => m.role).lastIndexOf('user')
  const action = (label: string, Icon: typeof Copy, run: () => void, pressed?: boolean) => (
    <button type="button" aria-label={label} title={label} aria-pressed={pressed} disabled={working} onClick={run} className="aria-pressed:bg-ink aria-pressed:text-card grid size-9 place-items-center rounded-full text-soft not-aria-pressed:hover:bg-ink/8 not-aria-pressed:hover:text-ink disabled:opacity-40">
      <Icon size={17} />
    </button>
  )
  return chat.map((m, i) => {
    const mine = m.role === 'user'
    return (
      <div key={i} data-role={m.role} className={`flex flex-col ${mine ? 'items-end' : 'items-start'}`}>
        {m.replyTo && (
          <p dir="auto" className="mb-1 line-clamp-2 max-w-[85%] border-s-2 border-line ps-2 text-sm text-soft wrap-anywhere">
            {m.replyTo}
          </p>
        )}
        {m.card && <AnswerSteps {...m.card} done />}
        <p dir="auto" className={mine ? 'max-w-[85%] rounded-[20px] rounded-ee-md bg-ink px-4 py-2.5 text-card whitespace-pre-wrap wrap-anywhere' : 'wrap-anywhere'}>
          {m.text}
        </p>
        {m.changed &&
          (m.changed.length ? (
            <p className="mt-1 text-sm font-semibold wrap-anywhere">
              Changed: {m.changed.slice(0, 4).join(', ')}
              {m.changed.length > 4 && ` and ${m.changed.length - 4} more`}
            </p>
          ) : (
            <p className="mt-1 rounded-full bg-ink/8 px-3 py-1.5 text-sm">Nothing in the app changed</p>
          ))}
        {m.steps && <Steps steps={m.steps} title={`Took ${m.took} s. Steps`} />}
        <div className="flex flex-wrap items-center">
          {action('Reply', Reply, () => on.reply(i))}
          {action('Copy', Copy, () => on.copy(i))}
          {mine && action('Edit', Edit, () => on.edit(i))}
          {i === lastUser && mine && action('Send again', Retry, () => on.again(i))}
          {!mine && i === chat.length - 1 && action('New answer', Retry, () => on.again(i - 1))}
          {!mine && action('Good answer', ThumbUp, () => on.good(i), m.rating === 'good')}
          {!mine && action('Not right', ThumbDown, () => on.bad(i), m.rating === 'bad')}
          {action('Delete', Trash, () => on.remove(i))}
          {i === undoable && (
            <button type="button" disabled={working} onClick={() => on.undo(i)} className="h-11 px-2 font-semibold underline disabled:opacity-40">
              Undo
            </button>
          )}
        </div>
      </div>
    )
  })
}
