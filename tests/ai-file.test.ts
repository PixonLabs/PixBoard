import { describe, expect, it } from 'vitest'
import { BadFile, planImport, readModelFile, writeModelFile } from '../src/shared/ai-file'
import { isVision, type AiNative, type KeyedModel } from '../src/shared/ai'
import { ask } from '../src/shared/ai-swap'

const md = (providers: object[]) => `# notes\n\nignored {\n\`\`\`json\n${JSON.stringify({ version: 1, providers })}\n\`\`\`\n`
const provider = (id: string, apiKey: string, models: object[], more: object = {}) => ({ id, name: id, apiKey, baseUrl: '', keyUrl: '', models, ...more })
let n = 0
const plan = (file: string, saved: KeyedModel[] = []) => planImport(readModelFile(file), saved, () => `new-${++n}`)
const mine: KeyedModel = { id: 'mine', name: 'Fast', provider: 'google', model: 'gemini-3.8-flash', url: 'https://generativelanguage.googleapis.com', key: 'old' }

describe('the model list file', () => {
  it('skips what has no key, or no account id on Cloudflare', () => {
    const got = plan(md([provider('groq', ' ', [{ id: 'a' }], { baseUrl: 'https://api.groq.com/openai/v1' }), provider('cloudflare', 'k', [{ id: 'b' }])]))
    expect(got.all).toEqual([])
    expect(got.skipped.map((s) => s.why)).toEqual(['no API key', 'no account id'])
    expect(plan(md([provider('cloudflare', 'k', [{ id: 'b' }], { accountId: 'acc' })])).added[0]!.url).toBe('https://api.cloudflare.com/client/v4/accounts/acc/ai/v1')
  })

  it('adds the vision models that are missing, and marks only those as vision', () => {
    const got = plan(md([provider('gemini', 'k', [{ id: 'gemini-3.8-flash' }, { id: 'other' }])]))
    expect(got.added.map((m) => [m.model, m.vision, m.provider])).toEqual([
      ['gemini-3.8-flash', true, 'google'],
      ['other', false, 'google'],
      ['gemini-3.5-flash-lite', true, 'google'],
    ])
  })

  it('merges by service and model, without duplicates or deletions', () => {
    const file = md([provider('gemini', 'new', [{ id: 'gemini-3.8-flash' }, { id: 'gemini-3.8-flash' }])])
    const other = { ...mine, id: 'other', model: 'kept' }
    const got = plan(file, [other, mine])
    expect(got.updated.map((m) => [m.id, m.name, m.key])).toEqual([['mine', 'Fast', 'new']])
    expect(got.all.map((m) => m.model)).toEqual(['kept', 'gemini-3.8-flash', 'gemini-3.5-flash-lite'])
    const again = plan(file, got.all)
    expect([again.added, again.updated]).toEqual([[], []])
  })

  it('comes back the same after an export, and leaves keys out when asked', () => {
    const first = plan(md([provider('zai', 'secret', [{ id: 'glm', enabled: false }], { baseUrl: 'https://api.z.ai/api/paas/v4', note: 'n' })]))
    const out = writeModelFile(first.all, true)
    const back = plan(out, first.all)
    expect([back.added, back.updated]).toEqual([[], []])
    expect(plan(out).all.map((m) => ({ ...m, id: '' }))).toEqual(first.all.map((m) => ({ ...m, id: '' })))
    const bare = writeModelFile(first.all, false)
    expect(bare).not.toContain('secret')
    expect(plan(bare).all).toEqual([])
  })

  it('refuses a bad file without repeating what is in it', () => {
    for (const bad of ['no block', '```json\n{"apiKey":"secret",\n```', md([{ id: 'x', apiKey: 'secret', models: 'none' }])]) {
      expect(() => readModelFile(bad)).toThrow(BadFile)
      try {
        readModelFile(bad)
      } catch (error) {
        expect(String(error)).not.toContain('secret')
      }
    }
  })

  it('sends images only to models that can read them, and skips the ones turned off', async () => {
    const asked: string[] = []
    const models = [{ ...mine, id: 'blind', model: 'x' }, { ...mine, id: 'off', enabled: false }, { ...mine, id: 'sees' }]
    expect(isVision(models[0]!)).toBe(false)
    const ai = {
      list: async () => models,
      post: async (id: string) => (asked.push(id), { status: 200, text: JSON.stringify({ candidates: [{ content: { parts: [{ text: 'ok' }] } }] }) }),
    } as unknown as AiNative
    await ask(ai, '', [], false, { images: true })
    expect(asked).toEqual(['sees'])
    models.pop()
    await expect(ask(ai, '', [], true, { images: true })).rejects.toThrow('can read images')
  })
})
