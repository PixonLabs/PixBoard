import { fromResponse, toRequest, type AiNative, type Message, type SavedModel } from './ai'

export class AiError extends Error {}

const REST = 5 * 60_000
const resting = new Map<string, number>()

/** Minutes a model that failed is still skipped for. 0 when it is not. */
export const restingFor = (id: string, now = Date.now()) => Math.max(0, Math.ceil(((resting.get(id) ?? 0) - now) / 60_000))

const reason = (status: number) =>
  status === 401 || status === 403 ? 'refused the key' : status === 429 ? 'is rate limited' : status >= 500 ? 'is down' : `refused the request (${status})`

export interface Asking {
  /** The answer must be one JSON object. */
  json?: boolean
  /** Told what is happening, in words for the person. */
  step?(text: string): void
  now?(): number
}

/** Asks the model in use, and with swap on the next one when it cannot answer. */
export async function ask(ai: AiNative, system: string, messages: Message[], swap: boolean, { json, step, now = Date.now }: Asking = {}): Promise<string> {
  const all = await ai.list()
  if (!all.length) throw new AiError('Add an AI model first.')
  const ready = all.filter((m) => (resting.get(m.id) ?? 0) <= now())
  const queue = swap ? (ready.length ? ready : all) : all.slice(0, 1)
  let last = ''
  for (const model of queue) {
    try {
      step?.(`Asking ${model.name} (${model.model})`)
      const post = (extras?: boolean) => {
        const { path, body } = toRequest(model, system, messages, extras)
        return ai.post(model.id, path, body)
      }
      let res = await post(json)
      if (json && res.status === 400) {
        step?.(`${model.name} refused the settings. Asking without them`)
        res = await post()
      }
      if (res.status >= 200 && res.status < 300) return fromResponse(model.provider, res.text)
      last = `${model.name} ${reason(res.status)}.`
    } catch (error) {
      console.error(error)
      const said = error instanceof Error ? error.message : String(error)
      // Linux and Windows wrap the reason in their own words.
      last = `${model.name} did not answer: ${said.replace(/^Error invoking remote method '[^']*': /, '')}`
    }
    step?.(last)
    resting.set(model.id, now() + REST)
  }
  throw new AiError(last)
}

/** One short question to one model. Always ends with a line to show, with the service's own reason when it has one. */
export async function testModel(ai: AiNative, model: SavedModel, wait = 60_000): Promise<string> {
  let timer: ReturnType<typeof setTimeout> | undefined
  const late = new Promise<never>((_, reject) => (timer = setTimeout(() => reject(new Error(`no answer after ${wait / 1000} seconds`)), wait)))
  try {
    const { path, body } = toRequest(model, 'Answer with one word.', [{ role: 'user', text: 'Say ok' }])
    const res = await Promise.race([ai.post(model.id, path, body), late])
    if (res.status >= 200 && res.status < 300) return 'It answers.'
    let why = ''
    try {
      why = JSON.parse(res.text).error?.message ?? ''
    } catch {
      // Not JSON: the status has to do.
    }
    return `It refused (${res.status}). ${why.slice(0, 200)}`.trim()
  } catch (error) {
    return `Failed: ${error instanceof Error ? error.message : String(error)}`
  } finally {
    clearTimeout(timer)
  }
}
