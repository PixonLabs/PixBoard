import { useState, type ReactNode } from 'react'
import { google } from '../platform/google'
import { pick, signIn, signOut, startOver, sync, useStorage, type Account, type Place } from './sync'

function GoogleMark() {
  return (
    <svg aria-hidden width={20} height={20} viewBox="0 0 48 48" className="block flex-none">
      <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
      <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
      <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
      <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
    </svg>
  )
}

export function AccountCard({ account, busy, error, onSignIn, onSignOut }: { account: Account | null; busy: boolean; error?: string; onSignIn(): void; onSignOut(): void }) {
  if (account)
    return (
      <div className="flex items-center gap-3">
        <span aria-hidden className="grid size-11 flex-none place-items-center rounded-full bg-accent text-lg font-semibold text-on-accent">
          {[...account.name][0]?.toUpperCase()}
        </span>
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="truncate font-semibold">{account.name}</span>
          <span className="truncate text-soft">{account.email}</span>
        </span>
        <button type="button" onClick={onSignOut} className="h-11 flex-none px-1 font-semibold underline">
          Sign out
        </button>
      </div>
    )
  return (
    <>
      <p className="text-soft">Sign in to keep your boards in your own Google Drive. PixBoard works without an account too.</p>
      <button
        type="button"
        // Stays pressable: after closing the browser tab, another press starts over.
        aria-busy={busy}
        onClick={onSignIn}
        className="flex h-12 items-center gap-3 self-start rounded-lg border border-line bg-white px-5 font-semibold text-[#1f1f1f] aria-busy:opacity-60"
      >
        <GoogleMark />
        {busy ? 'Waiting for Google…' : 'Continue with Google'}
      </button>
      {error && <p role="alert">{error}</p>}
    </>
  )
}

/** Takes a second press: what is only in that copy goes with it. */
function StartOver({ onPress }: { onPress(): void }) {
  const [sure, setSure] = useState(false)
  return (
    <>
      <button type="button" onClick={() => (sure ? onPress() : setSure(true))} className="h-11 self-start rounded-full border border-line px-5 font-semibold">
        {sure ? 'Press again to delete' : 'Delete it and save again'}
      </button>
      <p className="text-sm text-soft">Deletes only PixBoard's unreadable copy in Drive, then saves what is on this device. What was only in that copy is lost.</p>
    </>
  )
}

function Choice({ value, checked, disabled, onPick, title, children }: { value: Place; checked: boolean; disabled?: boolean; onPick(): void; title: string; children: ReactNode }) {
  return (
    <label className="flex cursor-pointer gap-3 rounded-2xl border border-line p-4 has-checked:border-mark has-checked:bg-ink/5 has-disabled:cursor-default has-disabled:opacity-60">
      <input type="radio" name="place" value={value} checked={checked} disabled={disabled} onChange={onPick} className="mt-0.5 size-5 flex-none accent-mark" />
      <span className="flex flex-col gap-1">
        <span className="font-semibold">{title}</span>
        <span className="text-soft">{children}</span>
      </span>
    </label>
  )
}

export function StorageCard({ available, place, account, status, busy, broken, onPick, onSync, onStartOver }: { available: boolean; place: Place; account: Account | null; status: string; busy: boolean; broken?: boolean; onPick(place: Place): void; onSync(): void; onStartOver(): void }) {
  return (
    <>
      <div role="radiogroup" aria-labelledby="storage" className="flex flex-col gap-3">
        <Choice value="device" checked={place === 'device'} onPick={() => onPick('device')} title="This device">
          Only here. Uninstalling PixBoard can delete them.
        </Choice>
        <Choice value="drive" checked={place === 'drive'} disabled={!available} onPick={() => onPick('drive')} title="Google Drive">
          {!available
            ? 'Not available in this build.'
            : `${account ? `In the Drive of ${account.email}, and on every device where you choose this.` : 'In your own Drive, and on every device where you choose this. Asks you to sign in.'} Works offline too.`}
        </Choice>
      </div>
      {place === 'drive' && (
        <div className="flex items-center justify-between gap-3">
          <p role="status" className="text-soft">
            {status}
          </p>
          <button type="button" disabled={busy} onClick={onSync} className="h-11 flex-none px-1 font-semibold underline disabled:opacity-60">
            Sync now
          </button>
        </div>
      )}
      {place === 'drive' && broken && !busy && <StartOver onPress={onStartOver} />}
    </>
  )
}

/** The two sections of Settings in the installed apps. `card` is how Settings draws a section. */
export function Storage({ card }: { card: string }) {
  const { place, account, status, needsSignIn, signingIn, syncing, error, broken } = useStorage()
  return (
    <>
      {google && (
        <section aria-labelledby="account" className={card}>
          <h2 id="account" className="text-[19px] font-semibold">
            Google account
          </h2>
          <AccountCard account={needsSignIn ? null : account} busy={signingIn} error={error} onSignIn={() => void signIn()} onSignOut={() => void signOut()} />
        </section>
      )}
      <section aria-labelledby="storage" className={card}>
        <h2 id="storage" className="text-[19px] font-semibold">
          Where boards are saved
        </h2>
        <StorageCard available={Boolean(google)} place={google ? place : 'device'} account={account} status={status} busy={syncing} broken={broken} onStartOver={startOver} onPick={(next) => void pick(next)} onSync={() => void sync()} />
      </section>
    </>
  )
}
