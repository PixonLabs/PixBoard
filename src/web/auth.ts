import { createAuthClient } from 'better-auth/react'
import { onDevice } from './platform/server'

// Never called in the installed apps, but it refuses to start on their app:// address without a web one.
export const auth = createAuthClient(onDevice ? { baseURL: 'http://localhost' } : undefined)

const local = { email: 'you@pixboard.local', password: 'local-only' }

/** Signs in without Google. The server allows this only on your own computer. */
export async function signInLocally() {
  const known = await auth.signIn.email(local)
  if (known.error) await auth.signUp.email({ ...local, name: 'You' })
}

/** Who is signed in. The installed apps have one user, the person holding the device. */
export const useUser: () => { userId?: string; isPending: boolean } = onDevice
  ? () => ({ userId: 'device', isPending: false })
  : () => {
      const session = auth.useSession()
      return { userId: session.data?.user.id, isPending: session.isPending }
    }
