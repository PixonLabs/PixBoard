// The model list as a Markdown file, to carry it between devices and apps. Only its ```json block is read.
import { z } from 'zod'
import { DEFAULT_URL, isVision, safeUrl, serviceId, SERVICES, VISION, type KeyedModel, type Provider } from './ai'

const text = z.string().trim()
const fileShape = z.object({
  version: z.literal(1),
  providers: z
    .array(
      z.object({
        id: text.min(1).max(100),
        name: text.max(100).default(''),
        apiKey: text.max(2000).default(''),
        accountId: text.max(200).optional(),
        baseUrl: text.max(500).default(''),
        keyUrl: text.max(500).default(''),
        note: text.max(500).optional(),
        models: z.array(z.object({ id: text.min(1).max(200), enabled: z.boolean().default(true), vision: z.boolean().optional() })).max(200),
      }),
    )
    .max(100),
})
export type ModelList = z.infer<typeof fileShape>

export class BadFile extends Error {}

/** Never says what was in the file: it holds keys. */
export function readModelFile(file: string): ModelList {
  const block = /^```json[ \t]*\r?\n([\s\S]*?)^```/m.exec(file)
  if (!block) throw new BadFile('This file has no ```json block with a model list.')
  let data: unknown
  try {
    data = JSON.parse(block[1]!)
  } catch {
    throw new BadFile('The ```json block in this file is not valid JSON.')
  }
  const read = fileShape.safeParse(data)
  if (!read.success) throw new BadFile(`This file is not a model list PixBoard can read (${read.error.issues[0]!.path.join('.') || 'top level'}).`)
  return read.data
}

/** The address and its format. An empty string when there is none to use. */
function address(id: string, baseUrl: string, accountId: string): { url: string; provider: Provider } {
  let url = baseUrl.replace(/\{accountId\}|<accountId>/g, accountId).replace(/\/+$/, '')
  if (!url && id === 'cloudflare') url = `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(accountId)}/ai/v1`
  if (!url) url = id === 'gemini' ? DEFAULT_URL.google : id === 'openai' || id === 'anthropic' ? DEFAULT_URL[id] : ''
  if (/^https:\/\/api\.anthropic\.com(\/v1)?$/.test(url)) return { url: DEFAULT_URL.anthropic, provider: 'anthropic' }
  // Gemini also speaks OpenAI's format, under /openai.
  if (/^https:\/\/generativelanguage\.googleapis\.com(\/v1(beta)?)?$/.test(url)) return { url: DEFAULT_URL.google, provider: 'google' }
  return { url, provider: 'openai' }
}

export interface Plan {
  /** The whole list as it would be. */
  all: KeyedModel[]
  added: KeyedModel[]
  updated: KeyedModel[]
  skipped: { what: string; why: string }[]
}

/** Merges a file into the saved models by service and model. Nothing is ever removed. */
export function planImport(file: ModelList, saved: KeyedModel[], newId: () => string = () => crypto.randomUUID()): Plan {
  const all = [...saved]
  const added: KeyedModel[] = []
  const updated: KeyedModel[] = []
  const skipped: Plan['skipped'] = []
  const done = new Set<string>()
  for (const p of file.providers) {
    const what = p.name || p.id
    const id = p.id.toLowerCase()
    const { url, provider } = address(id, p.baseUrl, p.accountId ?? '')
    const why = !p.apiKey ? 'no API key' : id === 'cloudflare' && !p.accountId ? 'no account id' : !safeUrl(url) ? 'no https address' : ''
    if (why) {
      skipped.push({ what, why })
      continue
    }
    const service = { id, name: what, keyUrl: p.keyUrl, ...(p.note && { note: p.note }), ...(p.accountId && { accountId: p.accountId }) }
    const known = VISION[serviceId({ url })] ? serviceId({ url }) : id
    const missing = (VISION[known] ?? []).filter((v) => !p.models.some((m) => m.id === v))
    for (const m of [...p.models, ...missing.map((v) => ({ id: v, enabled: true, vision: true }))]) {
      const at = all.findIndex((s) => s.model === m.id && (s.url === url || serviceId(s) === id))
      const vision = m.vision ?? Boolean(VISION[known]?.includes(m.id))
      const before = all[at]
      if (done.has(`${id} ${m.id}`)) continue
      done.add(`${id} ${m.id}`)
      if (!before) {
        const next = { id: newId(), name: what.slice(0, 40), provider, model: m.id, url, key: p.apiKey, vision, enabled: m.enabled, service }
        all.push(next)
        added.push(next)
        continue
      }
      // A model added for vision only says that it reads images.
      const next = missing.includes(m.id) ? { ...before, vision: true } : { ...before, provider, url, key: p.apiKey, vision, enabled: m.enabled, service }
      const same = next.url === before.url && next.provider === before.provider && next.key === before.key && next.vision === isVision(before) && next.enabled === (before.enabled ?? true)
      if (same) skipped.push({ what: `${what}: ${m.id}`, why: 'already saved' })
      else {
        all[at] = next
        updated.push(next)
      }
    }
  }
  return { all, added, updated, skipped }
}

export function writeModelFile(models: KeyedModel[], includeKeys: boolean): string {
  const groups = new Map<string, KeyedModel[]>()
  for (const m of models) {
    const group = JSON.stringify([serviceId(m), m.url, m.key])
    groups.set(group, [...(groups.get(group) ?? []), m])
  }
  const used = new Set<string>()
  const providers = [...groups.values()].map((group) => {
    const first = group[0]!
    const guide = SERVICES.find((s) => s.url === first.url)
    const service = group.find((m) => m.service)?.service
    let base = serviceId(first)
    if (base === first.url) base = new URL(first.url).hostname
    let id = base
    for (let n = 2; used.has(id); n++) id = `${base}-${n}`
    used.add(id)
    return {
      id,
      name: service?.name ?? guide?.name ?? first.name,
      apiKey: includeKeys ? first.key : '',
      ...(service?.accountId && { accountId: service.accountId }),
      baseUrl: first.url,
      keyUrl: service?.keyUrl || guide?.keys || '',
      ...(service?.note && { note: service.note }),
      models: group.map((m) => ({ id: m.model, enabled: m.enabled !== false, vision: isVision(m) })),
    }
  })
  const warning = includeKeys ? 'This file holds API keys as plain text. Keep it private, and never commit it.' : 'This file holds no API keys.'
  return `# PixBoard AI models\n\n${warning}\n\n\`\`\`json\n${JSON.stringify({ version: 1, providers }, null, 2)}\n\`\`\`\n`
}
