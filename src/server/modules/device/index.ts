import { createMiddleware } from 'hono/factory'
import type { Db } from '../../platform/db'
import type { Auth, Env } from '../../platform/http'
import { deviceRepo } from './repo'

/** Stands in for sign-in inside the installed apps: whoever holds the device is the one user. */
export async function deviceModule(db: Db): Promise<Auth> {
  const userId = await deviceRepo(db).owner()
  return {
    signIn: { google: false, localSignIn: false },
    requireUser: createMiddleware<Env>(async (c, next) => {
      c.set('userId', userId)
      await next()
    }),
  }
}
