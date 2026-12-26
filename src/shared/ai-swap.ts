import { fromResponse, toRequest, type AiNative, type Message } from './ai'

export class AiError extends Error {}

const REST = 5 * 60_000
const resting = new Map<string, number>()

/** Minutes a model that failed is still skipped for. 0 when it is not. */
export const restingFor = (id: string, now = Date.now()) => Math.max(0, Math.ceil(((resting.get(id) ?? 0) - now) / 60_000))

const reason = (status: number) =>
  status === 401 || status === 403 ? 'refused the key' : status === 429 ? 'is rate limited' : status >= 500 ? 'is down' : `refused the request (${status})`

/** Asks the model in use, and with swap on the next one when it cannot answer. */
export async function ask(ai: AiNative, system: string, messages: Message[], swap: boolean, now = Date.now): Promise<string> {
  const all = await ai.list()
  if (!all.length) throw new AiError('Add an AI model first.')
  const ready = all.filter((m) => (resting.get(m.id) ?? 0) <= now())
  const queue = swap ? (ready.length ? ready : all) : all.slice(0, 1)
  let last = ''
  for (const model of queue) {
    try {
      const { path, body } = toRequest(model, system, messages)
      const res = await ai.post(model.id, path, body)
      if (res.status >= 200 && res.status < 300) return fromResponse(model.provider, res.text)
      last = `${model.name} ${reason(res.status)}.`
    } catch (error) {
      console.error(error)
      last = `${model.name} did not answer. Check your connection.`
    }
    resting.set(model.id, now() + REST)
  }
  throw new AiError(last)
}
