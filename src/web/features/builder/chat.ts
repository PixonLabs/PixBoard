// What the chat actions do to a draft.
import type { Message } from '../../../shared/ai'
import type { Rated } from '../../app/ratings'
import { fromAnswer, type Said, type Saved, type Step } from './use-draft'

/** The draft as it was before message `at`: it and everything after it go, with their changes. */
export function rewind(s: Saved, at: number): Saved {
  const before = s.chat.slice(at).find((m) => m.before)?.before
  const chat = s.chat.slice(0, at)
  if (!before) return { ...s, chat }
  // Items typed by hand are not an answer's to take away.
  const items = [...before.samples, ...s.items.filter((i) => !fromAnswer(i))]
  return { ...s, chat, app: before.app, columns: before.columns, items, doubts: before.doubts }
}

/** Where the message at `at` and its answer start and end. */
export function exchange(chat: Said[], at: number): [from: number, to: number] {
  const from = chat[at]?.role === 'assistant' && chat[at - 1]?.role === 'user' ? at - 1 : at
  return [from, chat[from]?.role === 'user' && chat[from + 1]?.role === 'assistant' ? from + 2 : from + 1]
}

/** What a review message says when the person typed nothing. */
export const NOT_RIGHT = 'Not right. Check it against what I asked.'

/** What a review of the answer at `at` is about. */
export function reviewOf(chat: Said[], at: number): NonNullable<Said['review']> {
  const mine = chat[exchange(chat, at)[0]]
  // A review's own words may be only NOT_RIGHT: what it was about says more.
  const asked = mine?.role === 'user' ? (mine.review ? (mine.review.wanted ?? mine.review.asked) : mine.text) : ''
  return { asked, answered: chat[at]!.text, changed: chat[at]!.changed, lesson: chat[at]!.lesson }
}

/** The mistake a review is about, as it is remembered. */
export const mistake = (id: string, { asked, wanted, changed }: NonNullable<Said['review']>): Rated => ({ id, rating: 'bad', asked, wanted, did: changed })

/** What rating the answer at `at` leaves remembered under `id`. An answer to a review keeps the review's id, so a fix that worked replaces the mistake. */
export function ratedBy(chat: Said[], at: number, rating?: Said['rating']): { id: string; rated?: Rated } {
  const answer = chat[at]!
  const mine = chat[exchange(chat, at)[0]]
  const review = mine?.role === 'user' ? mine.review : undefined
  const id = review?.lesson ?? answer.lesson ?? crypto.randomUUID()
  // Without a rating, the mistake it was fixing is still one.
  if (!rating) return { id, rated: review?.lesson ? mistake(id, review) : undefined }
  const asked = review?.asked ?? (mine?.role === 'user' ? mine.text : '')
  return { id, rated: { id, rating, asked, wanted: review?.wanted, did: answer.changed } }
}

/** The person's message. In a review the typed words are what they wanted, and may be none. */
export function userMessage(typed: string, replyTo?: string, review?: Said['review']): Said {
  const text = typed.trim()
  if (!review) return { role: 'user', text, replyTo }
  const wanted = text === NOT_RIGHT ? undefined : text || undefined
  return { role: 'user', text: wanted ?? NOT_RIGHT, review: { ...review, wanted } }
}

const didWords = (did: string[]) => `changed${did.length ? `: ${did.join(', ')}` : ' nothing in the app'}`

const reviewWords = ({ asked, answered, changed, wanted }: NonNullable<Said['review']>) =>
  [
    'The person reviewed your answer and says it is not right.',
    `They had asked: "${asked.slice(0, 500)}"`,
    `You answered: "${answered.slice(0, 500)}"`,
    ...(changed ? [`PixBoard compared the app: that answer ${didWords(changed)}.`] : []),
    ...(wanted ? [`They wanted instead: "${wanted}"`] : []),
    'Compare what they asked for with the table and the pages in <board> as they are now, point by point. Fix what is missing or wrong in this same answer, and say in one or two sentences what was wrong. If it cannot be done, say so plainly and name the closest thing.',
  ].join('\n')

/** What the model reads: a reply carries the words it answers, and after an answer, what that one really did. */
export const forModel = (chat: Said[]): Message[] =>
  chat.map(({ role, text, replyTo, review }, i) => {
    const said = review ? reviewWords(review) : replyTo ? `About "${replyTo.slice(0, 500)}": ${text}` : text
    // In the person's message, not the answer: weak models copy what their own answers look like.
    const last = chat[i - 1]
    // A review of that very answer says it all itself.
    if (role !== 'user' || last?.role !== 'assistant' || review?.answered === last.text) return { role, text: said }
    const right = last.rating === 'good'
    const did = last.changed && `your last answer ${didWords(last.changed)}`
    const note = did ? `${did}${right ? '. The person marked it as right' : ''}` : right ? 'the person marked your last answer as right' : ''
    return { role, text: note ? `[PixBoard: ${note}]\n${said}` : said }
  })

/** The chat and the app it made, as a text to keep or send. No items and no keys. */
export function transcript(s: Saved, now: { problem?: string; steps?: Step[] } = {}): string {
  const steps = (list: Step[] = []) => list.map((x) => `- ${x.at} s: ${x.text}`)
  const said = s.chat.flatMap((m) => [`## ${m.role === 'user' ? 'You' : 'AI'}`, ...(m.replyTo ? [`> ${m.replyTo.replaceAll('\n', '\n> ')}`] : []), m.text, ...(m.changed ? [`Changed: ${m.changed.join(', ') || 'nothing in the app'}`] : []), ...(m.rating ? [`Rated: ${m.rating === 'good' ? 'good' : 'not right'}`] : []), ...(m.took === undefined ? [] : [`Took ${m.took} s`, ...steps(m.steps)]), ''])
  // Page code reads better on its own than inside the JSON.
  const app = s.app && s.app.format !== 1 ? { ...s.app, screens: s.app.screens.map((x) => ({ ...x, code: undefined })), functions: s.app.functions && { ...s.app.functions, code: undefined } } : s.app && { ...s.app, parts: s.app.parts.map((p) => (p.type === 'html' ? { ...p, code: undefined } : p)) }
  const pages = s.app && s.app.format !== 1 ? s.app.screens.flatMap((x) => (x.code ? [`### The page “${x.name}”`, '```tsx', x.code, '```', ''] : [])) : []
  if (s.app && s.app.format !== 1 && s.app.functions?.code) pages.push('### The functions', '```ts', s.app.functions.code, '```', '')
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
    ...pages,
  ].join('\n')
}
