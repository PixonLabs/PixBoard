import { CutOff, fromResponse, isVision, toRequest, type AiNative, type Message, type SavedModel } from './ai'

export class AiError extends Error {}

const REST = 5 * 60_000
const resting = new Map<string, number>()

/** Minutes a model that failed is still skipped for. 0 when it is not. */
export const restingFor = (id: string, now = Date.now()) => Math.max(0, Math.ceil(((resting.get(id) ?? 0) - now) / 60_000))

const reason = (status: number) =>
  status === 401 || status === 403 ? 'refused the key' : status === 429 ? 'is rate limited' : status >= 500 ? 'is down' : `refused the request (${status})`

/** The service's own words for why it refused, when it gave any. */
function said(text: string): string {
  try {
    return String(JSON.parse(text).error?.message ?? '').slice(0, 200)
  } catch {
    // Not JSON: the status has to do.
    return ''
  }
}

/** A rate limit that says when to come back, in milliseconds: "try again in 1m2.5s". */
function comeBack(text: string): number | undefined {
  const found = /try again in (?:(\d+)m(?!s))?(?:([\d.]+)(ms|s))?/i.exec(text)
  if (!found?.[1] && !found?.[2]) return
  return Number(found[1] ?? 0) * 60_000 + Number(found[2] ?? 0) * (found[3] === 'ms' ? 1 : 1000)
}

/** Longer waits than this go to the next model instead. */
const PATIENCE = 30_000

const SHORTER = '\nYour last answer was cut off because it was too long. Answer again, much shorter: compact JSON, short texts, at most three samples.'

export interface Asking {
  /** The answer must be one JSON object. */
  json?: boolean
  /** The request sends images, so only models that read them may answer. */
  images?: boolean
  /** Told what is happening, in words for the person. */
  step?(text: string): void
  now?(): number
  /** How long to wait before asking a service that is down once more. */
  pause?: number
}

/** Asks the model in use, and with swap on the next one when it cannot answer. */
export async function ask(ai: AiNative, system: string, messages: Message[], swap: boolean, { json, images, step, now = Date.now, pause = 3000 }: Asking = {}): Promise<string> {
  const saved = await ai.list()
  if (!saved.length) throw new AiError('Add an AI model first.')
  const on = saved.filter((m) => m.enabled !== false)
  if (!on.length) throw new AiError('All your AI models are turned off. Turn one on in Settings.')
  const all = images ? on.filter(isVision) : on
  if (!all.length) throw new AiError('No AI model with a key can read images. In Settings, add one marked Vision, such as gemini-3.8-flash.')
  const ready = all.filter((m) => (resting.get(m.id) ?? 0) <= now())
  const queue = swap ? (ready.length ? ready : all) : all.slice(0, 1)
  // Every model that could not answer, so the person sees more than the last one.
  const failed: string[] = []
  for (const model of queue) {
    const fail = (text: string) => {
      failed.push(text)
      step?.(text)
    }
    try {
      step?.(`Asking ${model.name} (${model.model})`)
      let extras = json
      let note = ''
      let waits = 0
      for (let attempt = 1; ; attempt++) {
        const post = () => {
          const { path, body } = toRequest(model, system + note, messages, extras)
          return ai.post(model.id, path, body)
        }
        let res = await post()
        if (extras && res.status === 400) {
          step?.(`${model.name} refused the settings. Asking without them`)
          extras = false
          res = await post()
        }
        if (res.status >= 200 && res.status < 300) {
          try {
            const answer = fromResponse(model.provider, res.text)
            resting.delete(model.id)
            return answer
          } catch (error) {
            if (attempt > 1 || !(error instanceof CutOff)) throw error
            step?.(`${model.name}’s answer was too long. Asking for a shorter one`)
            note = SHORTER
            continue
          }
        }
        console.error(`${model.name} (${model.model}) ${res.status}: ${said(res.text)}`)
        // Busy services are often back in seconds.
        if (res.status >= 500 && attempt === 1) {
          step?.(`${model.name} is down. Trying once more`)
          await new Promise((done) => setTimeout(done, pause))
          continue
        }
        const after = res.status === 429 ? comeBack(res.text) : undefined
        if (after !== undefined && after <= PATIENCE && waits++ < 2) {
          step?.(`${model.name} is at its limit. Waiting ${Math.ceil(after / 1000)} s`)
          // A little over, so the service's own clock has passed it.
          await new Promise((done) => setTimeout(done, after + Math.min(after, 1000)))
          attempt--
          continue
        }
        resting.set(model.id, now() + (after ?? REST))
        fail(`${model.name} ${reason(res.status)}.`)
        break
      }
    } catch (error) {
      console.error(error)
      const why = error instanceof Error ? error.message : String(error)
      // A long answer says nothing about the service: the model is not rested for it.
      if (!(error instanceof CutOff)) resting.set(model.id, now() + REST)
      // Linux and Windows wrap the reason in their own words.
      fail(`${model.name} did not answer: ${why.replace(/^Error invoking remote method '[^']*': /, '')}`)
    }
  }
  throw new AiError(failed.join(' '))
}

/** One short question to one model. Always ends with a line to show, with the service's own reason when it has one. */
export async function testModel(ai: AiNative, model: SavedModel, wait = 60_000): Promise<string> {
  let timer: ReturnType<typeof setTimeout> | undefined
  const late = new Promise<never>((_, reject) => (timer = setTimeout(() => reject(new Error(`no answer after ${wait / 1000} seconds`)), wait)))
  try {
    const { path, body } = toRequest(model, 'Answer with one word.', [{ role: 'user', text: 'Say ok' }])
    const res = await Promise.race([ai.post(model.id, path, body), late])
    if (res.status >= 200 && res.status < 300) return 'It answers.'
    return `It refused (${res.status}). ${said(res.text)}`.trim()
  } catch (error) {
    return `Failed: ${error instanceof Error ? error.message : String(error)}`
  } finally {
    clearTimeout(timer)
  }
}
