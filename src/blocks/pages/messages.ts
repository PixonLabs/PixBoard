// What a page's frame may say: all a custom screen may, and a few things more. The frame is never trusted.
import { z } from 'zod'
import { fromFrame } from '../parts/html-frame'

const text = z.string().max(500)
/** Everything a page saved, together. */
export const SAVED_SIZE = 20 * 1024

export const fromPage = z.discriminatedUnion('do', [
  ...fromFrame.options,
  z.strictObject({ do: z.literal('error'), text }),
  z.strictObject({ do: z.literal('warn'), text }),
  z.strictObject({ do: z.literal('save'), key: z.string().min(1).max(40), value: z.unknown().refine((v) => (JSON.stringify(v) ?? '').length <= 10 * 1024) }),
  z.strictObject({ do: z.literal('screen'), screen: z.string().max(64) }),
  z.strictObject({ do: z.literal('openTrash') }),
  z.strictObject({ do: z.literal('run'), name: z.string().max(64), input: z.unknown().refine((v) => (JSON.stringify(v) ?? '').length <= 10 * 1024) }),
  // The converter and the colors of options: the only column settings a page can change. The column's own check reads them.
  z.strictObject({ do: z.literal('color'), column: z.string().max(64), option: z.string().max(64), color: z.number() }),
  z.strictObject({ do: z.literal('money'), column: z.string().max(64), currency: z.string().max(3), custom: z.record(z.string().max(3), z.number()).optional() }),
])
export type FromPage = z.infer<typeof fromPage>

/** What a page saved, with one value more. What is too much is left out. */
export function withSaved(saved: Record<string, unknown>, key: string, value: unknown): Record<string, unknown> {
  const next = { ...saved, [key]: value }
  return JSON.stringify(next).length <= SAVED_SIZE ? next : saved
}
