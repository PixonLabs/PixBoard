import { HTTPException } from 'hono/http-exception'
import type { Context, MiddlewareHandler } from 'hono'
import type { ZodType } from 'zod'
import type { AppConfig } from '../../shared/types'

export type Env = { Variables: { userId: string } }

/** How the server knows who is asking. Sign-in fills it in online, and the device does in the installed apps. */
export interface Auth {
  signIn: AppConfig
  requireUser: MiddlewareHandler<Env>
  /** Answers /api/auth, where there is something to sign in to. */
  handler?(request: Request): Promise<Response>
}

export const notFound = (what: string) => new HTTPException(404, { message: `${what} not found` })
export const badRequest = (message: string) => new HTTPException(400, { message })

/** Reads the JSON body and checks it. */
export async function readBody<T>(c: Context, schema: ZodType<T>): Promise<T> {
  const parsed = schema.safeParse(await c.req.json().catch(() => undefined))
  if (parsed.success) return parsed.data
  const issue = parsed.error.issues[0]
  throw badRequest(issue ? `${issue.path.join('.') || 'body'}: ${issue.message}` : 'Invalid request')
}
