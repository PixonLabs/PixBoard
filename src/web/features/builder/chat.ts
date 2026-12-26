// What the chat actions do to a draft.
import type { Message } from '../../../shared/ai'
import type { Said, Saved } from './use-draft'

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
