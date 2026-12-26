// What the person thought of the builder's answers, remembered on this device for their other apps.
// Never the model's own words, which can be false claims, and never items.
import { useState } from 'react'
import { z } from 'zod'
import { ThumbDown, ThumbUp } from '../ui/icons'
import { useToast } from '../ui/overlays'

const KEY = 'ratings'
const MOST = 10

const rated = z.object({ id: z.string(), rating: z.enum(['good', 'bad']), asked: z.string(), wanted: z.string().optional(), did: z.array(z.string()).optional() })
export type Rated = z.infer<typeof rated>

/** Newest first. */
export function ratings(): Rated[] {
  try {
    const list: unknown = JSON.parse(localStorage.getItem(KEY) ?? '[]')
    return Array.isArray(list) ? list.flatMap((x) => rated.safeParse(x).data ?? []) : []
  } catch {
    return []
  }
}

/** False when it could not be written. Over the cap the oldest good one goes first: corrections teach more. */
function store(list: Rated[]) {
  const kept = [...list]
  while (kept.length > MOST) {
    const good = kept.findLastIndex((r, i) => i > 0 && r.rating === 'good')
    kept.splice(good < 0 ? kept.length - 1 : good, 1)
  }
  try {
    localStorage.setItem(KEY, JSON.stringify(kept))
    return true
  } catch (error) {
    console.error(error)
    return false
  }
}

export const remember = (one: Rated) => store([one, ...ratings().filter((r) => r.id !== one.id)])
export const forgetRating = (id: string) => store(ratings().filter((r) => r.id !== id))

const short = (words: string) => words.slice(0, 110)

/** One line for the model: what was asked, and what to repeat or avoid. */
export function lessonOf({ rating, asked, wanted, did }: Rated): string {
  const list = did?.join(', ')
  const line =
    rating === 'good'
      ? `Asked "${short(asked)}"${wanted ? `, meaning "${short(wanted)}"` : ''}. ${list ? `This was right: ${list}.` : did ? 'Changing nothing and saying so was right.' : 'The answer was right.'}`
      : `Asked "${short(asked)}"${wanted ? ` and wanted "${short(wanted)}"` : ''}. ${list ? `An answer that did this was not right: ${list}.` : did ? 'An answer that changed nothing in the app was not right.' : 'The answer was not right.'}`
  // What was changed comes last: it is the part that can be cut.
  return line.replace(/\s+/g, ' ').slice(0, 300)
}

/** The list in Settings. */
export function Ratings() {
  const toast = useToast()
  const [list, setList] = useState(ratings)
  const save = (next: Rated[]) => {
    store(next)
    setList(ratings())
  }
  const forget = (gone: Rated[], text: string) => {
    const before = ratings()
    save(before.filter((r) => !gone.some((g) => g.id === r.id)))
    // One rated since then stays, in front.
    toast({ text, undo: () => save([...ratings().filter((r) => !before.some((b) => b.id === r.id)), ...before]) })
  }
  return (
    <>
      <p className="text-soft">
        Your newest {MOST} ratings go with every request in the app builder, so the AI repeats what worked and avoids what didn't. They stay on this device and are sent to the AI model in use.
      </p>
      {!list.length && <p className="text-soft">Nothing yet. Rate an answer in the app builder and it shows here.</p>}
      <ul className="flex flex-col gap-3 empty:hidden">
        {list.map((r) => {
          const Icon = r.rating === 'good' ? ThumbUp : ThumbDown
          return (
            <li key={r.id} className="rounded-2xl border border-line p-3 wrap-anywhere">
              <p className="flex items-center gap-2 font-semibold">
                <Icon size={17} />
                {r.rating === 'good' ? 'Good' : 'Not right'}
              </p>
              <p dir="auto">{r.asked}</p>
              {r.wanted && (
                <p className="text-sm">
                  You wanted: <bdi>{r.wanted}</bdi>
                </p>
              )}
              {r.did && <p className="text-sm text-soft">{r.did.length ? `Changed: ${r.did.join(', ')}` : 'Nothing in the app changed'}</p>}
              <button type="button" aria-label={`Forget the rating of “${r.asked}”`} className="h-11 px-2 font-semibold underline" onClick={() => forget([r], 'Rating forgotten.')}>
                Forget
              </button>
            </li>
          )
        })}
      </ul>
      {list.length > 1 && (
        <button type="button" className="h-11 self-start px-2 font-semibold underline" onClick={() => forget(list, 'All ratings forgotten.')}>
          Forget all
        </button>
      )}
    </>
  )
}
