import { HTTPException } from 'hono/http-exception'
import type { Context } from 'hono'
import type { ZodType } from 'zod'

export type Env = { Variables: { userId: string } }

export const notFound = (what: string) => new HTTPException(404, { message: `${what} not found` })
export const badRequest = (message: string) => new HTTPException(400, { message })

/** Reads the JSON body and checks it. */
export async function readBody<T>(c: Context, schema: ZodType<T>): Promise<T> {
  const parsed = schema.safeParse(await c.req.json().catch(() => undefined))
  if (parsed.success) return parsed.data
  const issue = parsed.error.issues[0]
  throw badRequest(issue ? `${issue.path.join('.') || 'body'}: ${issue.message}` : 'Invalid request')
}
