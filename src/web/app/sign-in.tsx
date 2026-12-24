import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { api } from '../api'
import { auth, signInLocally } from '../auth'
import { Mark } from '../ui/icons'

export function SignIn() {
  const config = useQuery({ queryKey: ['config'], queryFn: api.config })
  const [busy, setBusy] = useState(false)
  const start = (how: () => Promise<unknown>) => async () => {
    setBusy(true)
    await how().catch(() => {})
    setBusy(false)
  }
  const button = 'h-12 rounded-lg px-5 font-semibold disabled:opacity-60'
  return (
    <main className="flex min-h-dvh flex-col items-start justify-center gap-8 bg-pine px-6 text-white md:px-[12vw]">
      <div className="flex items-center gap-4">
        <span className="origin-left scale-150 pe-3">
          <Mark />
        </span>
        <h1 className="text-[40px] leading-none font-bold tracking-tight">PixBoard</h1>
      </div>
      <p className="max-w-[32ch] text-xl">A board for anything, from a shopping list to your next exam.</p>
      <div className="flex flex-wrap gap-3">
        {config.data?.google && (
          <button type="button" disabled={busy} onClick={start(() => auth.signIn.social({ provider: 'google', callbackURL: location.pathname }))} className={`${button} bg-sun text-on-sun`}>
            Continue with Google
          </button>
        )}
        {config.data?.localSignIn && (
          <button type="button" disabled={busy} onClick={start(signInLocally)} className={`${button} ${config.data.google ? 'bg-white/16' : 'bg-sun text-on-sun'}`}>
            Continue on this computer
          </button>
        )}
        {config.isError && (
          <p>
            PixBoard can't reach its server.{' '}
            <button type="button" onClick={() => config.refetch()} className="h-11 font-semibold underline">
              Try again
            </button>
          </p>
        )}
      </div>
    </main>
  )
}
