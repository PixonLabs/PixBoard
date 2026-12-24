import { betterAuth } from 'better-auth'
import { drizzleAdapter } from 'better-auth/adapters/drizzle'
import { createMiddleware } from 'hono/factory'
import { HTTPException } from 'hono/http-exception'
import type { Db } from '../../platform/db'
import type { Auth, Env } from '../../platform/http'
import * as schema from '../../platform/schema'

export interface AuthSettings {
  /** Where the app is served, such as https://pixboard.example */
  baseURL: string
  secret: string
  google?: { clientId: string; clientSecret: string }
  /** Sign in without Google. Only the local server turns this on. */
  localSignIn?: boolean
}

export function authModule(db: Db, settings: AuthSettings): Auth {
  const auth = betterAuth({
    baseURL: settings.baseURL,
    secret: settings.secret,
    database: drizzleAdapter(db, { provider: 'pg', schema }),
    socialProviders: settings.google ? { google: settings.google } : {},
    emailAndPassword: { enabled: Boolean(settings.localSignIn) },
    // The signed cookie answers "who is this" for five minutes without asking the database.
    session: { cookieCache: { enabled: true, maxAge: 300 } },
    telemetry: { enabled: false },
  })
  return {
    signIn: { google: Boolean(settings.google), localSignIn: Boolean(settings.localSignIn) },
    handler: (request: Request) => auth.handler(request),
    requireUser: createMiddleware<Env>(async (c, next) => {
      const found = await auth.api.getSession({ headers: c.req.raw.headers })
      if (!found) throw new HTTPException(401, { message: 'Sign in first' })
      c.set('userId', found.user.id)
      await next()
    }),
  }
}
