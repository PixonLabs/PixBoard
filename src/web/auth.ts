import { createAuthClient } from 'better-auth/react'

export const auth = createAuthClient()

const local = { email: 'you@pixboard.local', password: 'local-only' }

/** Signs in without Google. The server allows this only on your own computer. */
export async function signInLocally() {
  const known = await auth.signIn.email(local)
  if (known.error) await auth.signUp.email({ ...local, name: 'You' })
}
