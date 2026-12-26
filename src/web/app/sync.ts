// Keeps the boards on the device and the copy in Google Drive the same.
import type { QueryClient } from '@tanstack/react-query'
import { useEffect, useSyncExternalStore } from 'react'
import { api, ApiError } from '../api'
import { syncModels } from '../../shared/model-sync'
import { ai, modelTimes, onModelsChanged } from '../platform/ai'
import { drive, MODELS, SignInNeeded, Unreadable, whoIs } from '../platform/drive'
import { google } from '../platform/google'

export type Place = 'device' | 'drive'
export interface Account {
  name: string
  email: string
}

interface State {
  place: Place
  account: Account | null
  status: string
  needsSignIn: boolean
  signingIn: boolean
  syncing: boolean
  error?: string
}

const KEY = 'storage'
let state: State = { place: 'device', account: null, status: '', needsSignIn: false, ...JSON.parse(localStorage.getItem(KEY) ?? '{}'), signingIn: false, syncing: false }
const listeners = new Set<() => void>()

function set(change: Partial<State>) {
  state = { ...state, ...change }
  const { place, account, status, needsSignIn } = state
  localStorage.setItem(KEY, JSON.stringify({ place, account, status, needsSignIn }))
  listeners.forEach((tell) => tell())
}

export const useStorage = () =>
  useSyncExternalStore(
    (changed) => {
      listeners.add(changed)
      return () => listeners.delete(changed)
    },
    () => state,
  )

let client: QueryClient | undefined
let tellSignedOut = () => {}
let again = false
let stale = false

/** Shows what a merge brought, but never over edits that are still being saved. */
function refresh() {
  stale = Boolean(client?.isMutating())
  if (!stale) void client?.invalidateQueries()
}

/** One sync at a time. A call during a sync runs one more after it. */
export async function sync() {
  if (state.syncing) {
    again = true
    return
  }
  set({ syncing: true })
  do {
    again = false
    await once()
  } while (again)
  set({ syncing: false })
}

async function once() {
  const { place, account } = state
  if (!google || place !== 'drive' || !account) return
  // Signing out or choosing the device during a sync ends it.
  const stillOn = () => state.place === 'drive' && state.account?.email === account.email
  set({ status: 'Saving to Google Drive…' })
  try {
    const token = (refused?: string) => google!.token(account.email, refused)
    const files = drive(token)
    const theirs = await files.read()
    if (!stillOn()) return
    if (theirs !== null && (await api.merge(theirs)).changed) refresh()
    const mine = await api.snapshot()
    if (!stillOn()) return
    if (mine !== theirs) await files.write(mine)
    if (ai && stillOn() && (await syncModels(ai, drive(token, MODELS), modelTimes))) void client?.invalidateQueries({ queryKey: ['models'] })
    set({ status: `Saved to Google Drive at ${new Date().toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}.`, needsSignIn: false })
  } catch (error) {
    if (!stillOn()) return
    console.error(error)
    if (error instanceof SignInNeeded) {
      if (!state.needsSignIn) tellSignedOut()
      set({ status: 'Google needs you to sign in again.', needsSignIn: true })
    } else {
      set({ status: error instanceof ApiError || error instanceof Unreadable ? error.message : 'Not saved to Google Drive yet. PixBoard will try again.' })
    }
  }
}

let attempt = 0
/** True when signed in. */
export async function signIn(): Promise<boolean> {
  const mine = ++attempt
  set({ signingIn: true, error: undefined })
  try {
    const account = await whoIs(await google!.signIn())
    if (mine !== attempt) return false
    // Another account must be chosen for Drive again, so boards never move there unasked.
    const other = state.account && state.account.email !== account.email
    set({ account, signingIn: false, needsSignIn: false, ...(other ? { place: 'device' } : {}) })
    void sync()
    return true
  } catch (error) {
    console.error(error)
    // 10 is Google's code for an app it doesn't know: no client for this package and signing key.
    const unknown = (error as { code?: string }).code === '10'
    if (mine === attempt) set({ signingIn: false, error: unknown ? "Google doesn't know this app. Its Google setup is missing or doesn't match." : 'Google sign-in did not finish. Try again.' })
    return false
  }
}

export async function signOut() {
  const email = state.account?.email
  set({ place: 'device', account: null, status: '', needsSignIn: false, error: undefined })
  if (email) await google?.signOut(email).catch(console.error)
}

export async function pick(place: Place) {
  if (place === 'device') {
    attempt++
    return set({ place, signingIn: false })
  }
  if ((!state.account || state.needsSignIn) && !(await signIn())) return
  set({ place, status: '' })
  void sync()
}

/** Syncs when the app opens, after edits, when the connection returns and when it comes back to the front. */
export function useSync(queries: QueryClient, onSignedOut: () => void) {
  useEffect(() => {
    if (!google) return
    client = queries
    tellSignedOut = onSignedOut
    let timer: ReturnType<typeof setTimeout> | undefined
    const now = () => {
      clearTimeout(timer)
      timer = undefined
      void sync()
    }
    const stopWatching = queries.getMutationCache().subscribe((event) => {
      if (stale && !queries.isMutating()) refresh()
      if (event.type !== 'updated' || event.action.type !== 'success' || state.place !== 'drive') return
      clearTimeout(timer)
      timer = setTimeout(now, 3000)
    })
    // Going to the back may be the last chance to save what is waiting.
    const seen = () => (document.visibilityState === 'visible' || timer) && now()
    addEventListener('online', now)
    onModelsChanged(now)
    document.addEventListener('visibilitychange', seen)
    void sync()
    return () => {
      clearTimeout(timer)
      onModelsChanged(() => {})
      stopWatching()
      removeEventListener('online', now)
      document.removeEventListener('visibilitychange', seen)
    }
  }, [queries, onSignedOut])
}
