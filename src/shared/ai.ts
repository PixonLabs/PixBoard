// The person's own AI models. The key stays on the native side: the screens can save one but never read it.
export type Provider = 'anthropic' | 'openai' | 'google'

export interface SavedModel {
  id: string
  name: string
  provider: Provider
  model: string
  /** The service's address, without a trailing slash. The native side adds the key only to this one. */
  url: string
  /** Can read images. Unset for a model added by hand: see `isVision`. */
  vision?: boolean
  /** False skips the model. Unset means on. */
  enabled?: boolean
  /** What an imported file said about the service, kept for the next export. */
  service?: { id: string; name: string; keyUrl: string; note?: string; accountId?: string }
}

/** A model with its key. Only for the sync between a person's own devices. */
export type KeyedModel = SavedModel & { key: string }

/** What the Linux and Windows window and the Android app offer the screens. */
export interface AiNative {
  /** In fallback order: the first one is in use. */
  list(): Promise<SavedModel[]>
  /** A key is needed for a new model, and when the address or the provider changes. */
  save(model: SavedModel, key?: string): Promise<void>
  remove(id: string): Promise<void>
  order(ids: string[]): Promise<void>
  /** Everything with its keys, and putting it back, so the sync can carry it to Drive. */
  export(): Promise<KeyedModel[]>
  replace(models: KeyedModel[]): Promise<void>
  /** Sends `body` to the model's address plus `path`, with the key. */
  post(id: string, path: string, body: string): Promise<{ status: number; text: string }>
}

export interface Message {
  role: 'user' | 'assistant'
  text: string
}

export const DEFAULT_URL: Record<Provider, string> = {
  anthropic: 'https://api.anthropic.com',
  openai: 'https://api.openai.com/v1',
  google: 'https://generativelanguage.googleapis.com',
}

export interface Service {
  name: string
  /** What it costs. */
  free: string
  provider: Provider
  url: string
  model: string
  keys: string
  note?: string
}

/** Services the "?" guide offers, the same ones as PixDroid's. Model ids change often: check them before a release. */
export const SERVICES: Service[] = [
  { name: 'Groq', free: 'Free tier, very fast', provider: 'openai', url: 'https://api.groq.com/openai/v1', model: 'openai/gpt-oss-120b', keys: 'https://console.groq.com/keys' },
  { name: 'Gemini', free: 'Free tier, good with Hebrew', provider: 'google', url: DEFAULT_URL.google, model: 'gemini-3.8-flash', keys: 'https://aistudio.google.com/apikey' },
  { name: 'Cerebras', free: 'Free tier, very fast', provider: 'openai', url: 'https://api.cerebras.ai/v1', model: 'gpt-oss-120b', keys: 'https://cloud.cerebras.ai' },
  { name: 'OpenRouter', free: 'Many models ending in :free, small daily cap', provider: 'openai', url: 'https://openrouter.ai/api/v1', model: 'openai/gpt-oss-120b:free', keys: 'https://openrouter.ai/keys' },
  { name: 'Mistral', free: 'Free Experiment tier, low limits', provider: 'openai', url: 'https://api.mistral.ai/v1', model: 'mistral-small-latest', keys: 'https://console.mistral.ai/api-keys' },
  { name: 'GitHub Models', free: 'Free with a GitHub account, tight limits', provider: 'openai', url: 'https://models.github.ai/inference', model: 'openai/gpt-4.1-mini', keys: 'https://github.com/settings/personal-access-tokens', note: 'Use a GitHub token as the key.' },
  { name: 'OpenAI', free: 'Paid', provider: 'openai', url: DEFAULT_URL.openai, model: 'gpt-6.2-sol', keys: 'https://platform.openai.com/api-keys' },
  { name: 'Anthropic (Claude)', free: 'Paid', provider: 'anthropic', url: DEFAULT_URL.anthropic, model: 'claude-sonnet-5-6', keys: 'https://platform.claude.com/settings/keys' },
]

/** The models known to read images, by service. An import adds them to these services. */
export const VISION: Record<string, string[]> = {
  gemini: ['gemini-3.8-flash', 'gemini-3.5-flash-lite'],
  openrouter: ['google/gemma-4-31b-it:free', 'nvidia/nemotron-3.5-super-vl:free'],
  zai: ['glm-4.6v-flash'],
}

const HOSTS: Record<string, string> = {
  'generativelanguage.googleapis.com': 'gemini',
  'openrouter.ai': 'openrouter',
  'api.z.ai': 'zai',
  'open.bigmodel.cn': 'zai',
  'api.cloudflare.com': 'cloudflare',
  'api.groq.com': 'groq',
  'api.cerebras.ai': 'cerebras',
  'api.mistral.ai': 'mistral',
  'models.github.ai': 'github',
  'api.openai.com': 'openai',
  'api.anthropic.com': 'anthropic',
}

/** The service a model belongs to: what its file said, else what its address shows, else the address itself. */
export function serviceId(m: Pick<SavedModel, 'url' | 'service'>): string {
  if (m.service) return m.service.id
  try {
    return HOSTS[new URL(m.url).hostname] ?? m.url
  } catch {
    return m.url
  }
}

export const isVision = (m: SavedModel) => m.vision ?? Boolean(VISION[serviceId(m)]?.includes(m.model))

/** Only https, except this computer itself, for local models. */
export function safeUrl(url: string): boolean {
  try {
    const u = new URL(url)
    return !u.username && !u.password && !u.search && !u.hash && (u.protocol === 'https:' || (u.protocol === 'http:' && ['localhost', '127.0.0.1'].includes(u.hostname)))
  } catch {
    return false
  }
}

/** `true` asks for a JSON answer and little thinking, 'quick' for little thinking only. A service that refuses is asked again without. */
export function toRequest(m: SavedModel, system: string, messages: Message[], extras: boolean | 'quick' = false): { path: string; body: string } {
  const json = extras === true
  if (m.provider === 'anthropic') {
    return { path: '/v1/messages', body: JSON.stringify({ model: m.model, max_tokens: 16000, system, messages: messages.map((x) => ({ role: x.role, content: x.text })) }) }
  }
  if (m.provider === 'google') {
    return {
      path: `/v1beta/models/${encodeURIComponent(m.model)}:generateContent`,
      // Newer Gemini models think at length by default: minutes for one app.
      body: JSON.stringify({ ...((json || (extras && /^gemini-[3-9]/.test(m.model))) && { generationConfig: { ...(json && { responseMimeType: 'application/json' }), ...(/^gemini-[3-9]/.test(m.model) && { thinkingConfig: { thinkingLevel: 'low' } }) } }), systemInstruction: { parts: [{ text: system }] }, contents: messages.map((x) => ({ role: x.role === 'user' ? 'user' : 'model', parts: [{ text: x.text }] })) }),
    }
  }
  return { path: '/chat/completions', body: JSON.stringify({ model: m.model, ...(json && { response_format: { type: 'json_object' } }), ...(extras && m.model.includes('gpt-oss') && { reasoning_effort: 'low' }), messages: [{ role: 'system', content: system }, ...messages.map((x) => ({ role: x.role, content: x.text }))] }) }
}

export class CutOff extends Error {
  /** As far as the answer got, for whoever writes it next. */
  constructor(message: string, readonly partial = '') {
    super(message)
  }
}

/** The answer's text, or an error when there is none. */
export function fromResponse(provider: Provider, text: string): string {
  const data = JSON.parse(text)
  // Half an app is no app: say so instead of reading it.
  const stopped = provider === 'anthropic' ? data.stop_reason : provider === 'google' ? data.candidates?.[0]?.finishReason : data.choices?.[0]?.finish_reason
  const found: string | undefined =
    provider === 'anthropic'
      ? data.content?.filter((c: { type: string }) => c.type === 'text').map((c: { text: string }) => c.text).join('')
      : provider === 'google'
        ? data.candidates?.[0]?.content?.parts?.map((p: { text?: string }) => p.text ?? '').join('')
        : data.choices?.[0]?.message?.content
  if (['max_tokens', 'MAX_TOKENS', 'length'].includes(stopped)) throw new CutOff('The answer was cut off: it was too long', found)
  if (!found) throw new Error('The model sent an empty answer')
  return found
}
