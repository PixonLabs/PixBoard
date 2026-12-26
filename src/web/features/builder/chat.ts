// What the chat actions do to a draft.
import type { Message } from '../../../shared/ai'
import type { Said, Saved, Step } from './use-draft'

/** The draft as it was before message `at`: it and everything after it go, with their changes. */
export function rewind(s: Saved, at: number, onBoard: boolean): Saved {
  const before = s.chat.slice(at).find((m) => m.before)?.before
  const chat = s.chat.slice(0, at)
  if (!before) return { ...s, chat }
  // A real board's items are not the draft's to restore.
  const items = onBoard ? s.items : [...before.samples, ...s.items.filter((i) => !i.id.startsWith('sample-'))]
  return { ...s, chat, app: before.app, columns: before.columns, items }
}

/** Where the message at `at` and its answer start and end. */
export function exchange(chat: Said[], at: number): [from: number, to: number] {
  const from = chat[at]?.role === 'assistant' && chat[at - 1]?.role === 'user' ? at - 1 : at
  return [from, chat[from]?.role === 'user' && chat[from + 1]?.role === 'assistant' ? from + 2 : from + 1]
}

/** What the model reads: a reply carries the words it answers, and after an answer, what that one really did. */
export const forModel = (chat: Said[]): Message[] =>
  chat.map(({ role, text, replyTo }, i) => {
    const said = replyTo ? `About "${replyTo.slice(0, 500)}": ${text}` : text
    // In the person's message, not the answer: weak models copy what their own answers look like.
    const last = chat[i - 1]
    const did = role === 'user' && last?.role === 'assistant' ? last.changed : undefined
    const note = did ? `[PixBoard: your last answer changed${did.length ? `: ${did.join(', ')}` : ' nothing in the app'}]\n` : ''
    return { role, text: note + said }
  })

/** The chat and the app it made, as a text to keep or send. No items and no keys. */
export function transcript(s: Saved, now: { problem?: string; steps?: Step[] } = {}): string {
  const steps = (list: Step[] = []) => list.map((x) => `- ${x.at} s: ${x.text}`)
  const said = s.chat.flatMap((m) => [`## ${m.role === 'user' ? 'You' : 'AI'}`, ...(m.replyTo ? [`> ${m.replyTo.replaceAll('\n', '\n> ')}`] : []), m.text, ...(m.took === undefined ? [] : [`Took ${m.took} s`, ...steps(m.steps)]), ''])
  const app = s.app && { ...s.app, parts: s.app.parts.map((p) => (p.type === 'html' ? { ...p, code: undefined } : p)) }
  return [
    `# ${s.app?.name ?? s.name}`,
    '',
    ...said,
    ...(now.problem ? ['## Problem', now.problem, ...steps(now.steps), ''] : []),
    '## The app',
    '```json',
    JSON.stringify({ columns: s.columns.map(({ id, type, name, settings }) => ({ id, type, name, settings })), app }, null, 2),
    '```',
    '',
  ].join('\n')
}
