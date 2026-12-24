import { createApp } from '../src/server/app'
import { authModule } from '../src/server/modules/auth/index'
import { openLocalDb } from '../src/server/platform/db.local'

const origin = 'http://localhost:5173'
export const newId = () => crypto.randomUUID()

export async function startApp() {
  const { db, close } = await openLocalDb()
  const app = createApp(db, authModule(db, { baseURL: origin, secret: 'a-test-secret-that-is-long-enough-1234', localSignIn: true }))

  /** Signs a new person up and returns a way to call the API as them. */
  async function person(name: string) {
    const res = await app.request(`${origin}/api/auth/sign-up/email`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin },
      body: JSON.stringify({ name, email: `${name}@test.local`, password: 'password-1234' }),
    })
    if (!res.ok) throw new Error(`sign up failed: ${res.status} ${await res.text()}`)
    const cookie = res.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ')
    return async (method: string, path: string, body?: unknown) => {
      const r = await app.request(`${origin}/api/v1${path}`, {
        method,
        headers: { cookie, origin, ...(body === undefined ? {} : { 'content-type': 'application/json' }) },
        body: body === undefined ? undefined : JSON.stringify(body),
      })
      const text = await r.text()
      return { status: r.status, body: text ? JSON.parse(text) : null }
    }
  }
  return { app, db, close, person }
}
