import { CutOff, fromResponse, isVision, toRequest, type AiNative, type Message, type SavedModel } from './ai'

export class AiError extends Error {}

const REST = 5 * 60_000
const resting = new Map<string, number>()
/** When a short rate limit ends. Such a model is worth waiting for once nothing else answers. */
const limited = new Map<string, number>()

/** Minutes a model that failed is still skipped for. 0 when it is not. */
export const restingFor = (id: string, now = Date.now()) => Math.max(0, Math.ceil(((resting.get(id) ?? 0) - now) / 60_000))

const reason = (status: number) =>
  status === 401 || status === 403 ? 'refused the key' : status === 429 ? 'is rate limited' : status >= 500 ? 'is down' : `refused the request (${status})`

/** The service's own words for why it refused, when it gave any. */
function said(text: string): string {
  try {
    return String(JSON.parse(text).error?.message ?? '').slice(0, 300)
  } catch {
    // Not JSON: the status has to do.
    return ''
  }
}

/** A rate limit that says when to come back, in milliseconds: "try again in 1m2.5s", "retry in 9s". */
function comeBack(text: string): number | undefined {
  const found = /(?:(?:try again|retry) in |"retryDelay":\s*")(?:(\d+)m(?!s))?(?:([\d.]+)(ms|s))?/i.exec(text)
  if (!found?.[1] && !found?.[2]) return
  return Number(found[1] ?? 0) * 60_000 + Number(found[2] ?? 0) * (found[3] === 'ms' ? 1 : 1000)
}

/** The longest rate limit worth waiting out: free services count by the minute. */
const PATIENCE = 65_000

/** The device could not reach the service: Android's, Linux's and Windows' words for it. */
const OFFLINE = /UnknownHost|SocketException|ConnectException|Unable to resolve host|ENOTFOUND|EAI_AGAIN|ENETUNREACH|ERR_INTERNET_DISCONNECTED|ERR_NAME_NOT_RESOLVED|ERR_NETWORK_CHANGED|fetch failed/i

/** Sent after a cut-off answer, to whichever model writes it again. */
const CONTINUE = 'That answer was cut off because it was too long. Send the whole answer again, complete and much shorter, keeping what it does.'

const SHORTER = '\nYour last answer was cut off because it was too long. Answer again, much shorter: compact JSON, short texts, at most three samples.'

export interface Asking {
  /** The answer must be one JSON object. */
  json?: boolean
  /** Little thinking, for an answer that is not JSON. */
  quick?: boolean
  /** The request sends images, so only models that read them may answer. */
  images?: boolean
  /** Told what is happening, in words for the person. */
  step?(text: string): void
  /** Models whose answers could not be used: asked only after the others. */
  avoid?: string[]
  /** Told which model answered. */
  answered?(id: string): void
  now?(): number
  /** How long to wait before asking a service that is down once more. */
  pause?: number
  /** How long one model may take before the next one is asked too. */
  patience?: number
}

/** Asks the model in use, and with swap on the next one when it cannot answer. */
export async function ask(ai: AiNative, system: string, messages: Message[], swap: boolean, { json, quick, images, step, avoid = [], answered, now = Date.now, pause = 3000, patience = json ? 30_000 : 45_000 }: Asking = {}): Promise<string> {
  const saved = await ai.list()
  if (!saved.length) throw new AiError('Add an AI model first.')
  const on = saved.filter((m) => m.enabled !== false)
  if (!on.length) throw new AiError('All your AI models are turned off. Turn one on in Settings.')
  const all = images ? on.filter(isVision) : on
  if (!all.length) throw new AiError('No AI model with a key can read images. In Settings, add one marked Vision, such as gemini-3.8-flash.')
  const ready = all.filter((m) => (resting.get(m.id) ?? 0) <= now())
  const due = (m: SavedModel) => limited.get(m.id) ?? 0
  const soon = all.filter((m) => !ready.includes(m) && due(m) && due(m) - now() <= PATIENCE).sort((a, b) => due(a) - due(b))
  // A model whose answer was refused goes behind the other ready ones, still ahead of any that must be waited for.
  const behind = (list: SavedModel[]) => [...list].sort((a, b) => Number(avoid.includes(a.id)) - Number(avoid.includes(b.id)))
  const queue = swap ? (ready.length || soon.length ? [...behind(ready), ...soon] : behind(all)) : all.slice(0, 1)
  const waits = new Map<string, number>()
  // What a cut-off answer leaves for the next try, on this model or another.
  let history = messages
  let note = ''
  // Every model that could not answer, so the person sees more than the last one.
  const failed: string[] = []
  // No answer from a few services in a row means the device is offline: they are then asked again in turn until one is reached.
  const cut: SavedModel[] = []
  let streak = 0
  let waiting = false
  let checks = 0
  const reached = () => {
    if (waiting) queue.push(...cut.splice(0))
    waiting = false
    streak = 0
  }
  // Models that take long. The next one is asked meanwhile, and the first answer wins.
  const slow: Promise<{ id: string; answer: string }>[] = []
  const won = ({ id, answer }: { id: string; answer: string }) => {
    resting.delete(id)
    limited.delete(id)
    answered?.(id)
    return answer
  }
  // A rate-limited model goes back into the queue, behind every model not tried yet.
  for (let i = 0; i < queue.length; i++) {
    const model = queue[i]!
    const last = () => i === queue.length - 1
    const fail = (text: string) => {
      failed.push(text)
      step?.(text)
    }
    try {
      if (waiting) await new Promise((done) => setTimeout(done, pause))
      const wait = due(model) - now()
      if (wait > 0 && wait <= PATIENCE) {
        step?.(`${model.name} is at its limit. Waiting ${Math.ceil(wait / 1000)} s`)
        // A little over, so the service's own clock has passed it.
        await new Promise((done) => setTimeout(done, wait + Math.min(wait, 1000)))
      }
      if (!waiting) step?.(`Asking ${model.name} (${model.model})`)
      let extras: boolean | 'quick' = json ? true : quick ? 'quick' : false
      for (let attempt = 1; ; attempt++) {
        const post = () => {
          const { path, body } = toRequest(model, system + note, history, extras)
          return ai.post(model.id, path, body)
        }
        const settled = async () => {
          const res = await post()
          if (!extras || res.status !== 400) return res
          step?.(`${model.name} refused the settings. Asking without them`)
          extras = false
          return post()
        }
        const asked = settled()
        let timer: ReturnType<typeof setTimeout> | undefined
        const first = await Promise.race([
          asked,
          // One that fails after all is out of the race.
          ...slow.map((s) => s.catch(() => new Promise<never>(() => {}))),
          ...(last() ? [] : [new Promise<'slow'>((done) => (timer = setTimeout(done, patience, 'slow')))]),
        ]).finally(() => clearTimeout(timer))
        if (first === 'slow') {
          slow.push(asked.then((res) => ({ id: model.id, answer: fromResponse(model.provider, res.text) })))
          // Also handled when it is waited for. One that lost the connection is not at fault.
          slow.at(-1)!.catch((error) => OFFLINE.test(String(error?.message)) && resting.delete(model.id))
          resting.set(model.id, now() + REST)
          failed.push(`${model.name} took too long.`)
          step?.(`${model.name} is taking long. Asking another model too`)
          break
        }
        if ('answer' in first) {
          asked.catch(() => {})
          return won(first)
        }
        const res = first
        reached()
        if (res.status >= 200 && res.status < 300) {
          try {
            return won({ id: model.id, answer: fromResponse(model.provider, res.text) })
          } catch (error) {
            if (!(error instanceof CutOff)) throw error
            // A little of it is enough to go on, and free services count every token.
            if (error.partial) history = [...messages, { role: 'assistant', text: error.partial.slice(0, 4000) }, { role: 'user', text: CONTINUE }]
            else note = SHORTER
            if (!last()) {
              fail(`${model.name}’s answer was too long.`)
              break
            }
            if (attempt > 1) throw error
            step?.(`${model.name}’s answer was too long. Asking for a shorter one`)
            continue
          }
        }
        console.error(`${model.name} (${model.model}) ${res.status}: ${said(res.text)}`)
        // Busy services are often back in seconds, but another model is quicker still.
        if (res.status >= 500 && attempt === 1 && last()) {
          step?.(`${model.name} is down. Trying once more`)
          await new Promise((done) => setTimeout(done, pause))
          continue
        }
        const after = res.status === 429 ? comeBack(res.text) : undefined
        // One busy answer with others to ask is a short rest, not a long one.
        resting.set(model.id, now() + (after ?? (res.status >= 500 && attempt === 1 ? 60_000 : REST)))
        if (after !== undefined && after <= PATIENCE) {
          limited.set(model.id, now() + after)
          const tried = waits.get(model.id) ?? 0
          if (tried < 2) {
            waits.set(model.id, tried + 1)
            if (!last()) step?.(`${model.name} is at its limit. Trying another model`)
            let at = queue.length
            while (at > i + 1 && due(queue[at - 1]!) > due(model)) at--
            queue.splice(at, 0, model)
            break
          }
        } else limited.delete(model.id)
        fail(`${model.name} ${reason(res.status)}.`)
        break
      }
    } catch (error) {
      console.error(error)
      const why = error instanceof Error ? error.message : String(error)
      // A lost connection says nothing about the service: the model is not rested for it.
      if (OFFLINE.test(why)) {
        cut.push(model)
        streak++
        if (waiting) {
          // Time away from the screen does not count: a phone saving power cuts an app off there.
          if (!globalThis.document?.hidden) checks++
          if (checks >= 10) break
        } else {
          if (streak === 1) step?.(`${model.name} could not be reached`)
          // One unreachable service beside ones that answered is more likely a wrong address.
          if (streak >= 2 || (last() && !failed.length)) {
            waiting = true
            step?.('No internet connection. Waiting for it')
          }
        }
        if (waiting && last()) queue.push(cut.shift()!)
        continue
      }
      // Neither does a long answer.
      if (!(error instanceof CutOff)) resting.set(model.id, now() + REST)
      // Linux and Windows wrap the reason in their own words.
      fail(`${model.name} did not answer: ${why.replace(/^Error invoking remote method '[^']*': /, '')}`)
    }
  }
  if (slow.length) {
    step?.('Waiting for the slow one after all')
    const late = await Promise.any(slow).catch(() => undefined)
    if (late) return won(late)
  }
  const offline = checks >= 10 || !failed.length
  throw new AiError(offline ? 'Could not reach the AI service. Check your internet connection and try again.' : [...failed, ...cut.map((m) => `${m.name} could not be reached.`)].join(' '))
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
