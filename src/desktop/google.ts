// Google sign-in for Linux and Windows: the person signs in with their own browser, which answers to this computer (OAuth with PKCE).
import { createHash, randomBytes } from 'node:crypto'
import { createServer } from 'node:http'
import type { Google } from '../shared/desktop'

const SCOPE = 'https://www.googleapis.com/auth/drive.appdata'
const PICK_SCOPE = 'https://www.googleapis.com/auth/drive.file'

export interface Settings {
  clientId: string
  /** Google wants it from desktop apps, though one that ships inside an app is no secret. */
  clientSecret: string
  openBrowser(url: string): Promise<void>
  fetch: typeof fetch
  /** Keeps the lasting key (the refresh token) on this computer. */
  store: { read(): Promise<string | null>; write(key: string): Promise<void>; clear(): Promise<void> }
}

interface Tokens {
  access_token: string
  expires_in: number
  refresh_token?: string
  scope?: string
  error?: string
}

export function desktopGoogle({ clientId, clientSecret, openBrowser, fetch, store }: Settings): Google & { pickFile(types: string): Promise<string | null>; saveFile(name: string, text: string, type: string): Promise<void> } {
  let cached: { token: string; until: number } | undefined
  let refreshing: Promise<string | null> | undefined
  let cancel: (() => void) | undefined
  /** Grows with every sign-in and sign-out, so an answer that comes late is dropped. */
  let account = 0

  async function ask(params: Record<string, string>) {
    const res = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ client_id: clientId, client_secret: clientSecret, ...params }).toString(),
    })
    const tokens = (await res.json().catch(() => ({}))) as Tokens
    return { ok: res.ok, status: res.status, tokens }
  }
  const remember = (t: Tokens) => {
    cached = { token: t.access_token, until: Date.now() + (t.expires_in - 60) * 1000 }
    return t.access_token
  }

  async function refresh(): Promise<string | null> {
    const mine = account
    const key = await store.read()
    if (!key) return null
    const { ok, status, tokens } = await ask({ grant_type: 'refresh_token', refresh_token: key })
    if (mine !== account) return null
    if (tokens.error === 'invalid_grant') {
      await store.clear()
      return null
    }
    if (!ok) throw new Error(`Google answered ${status}`)
    return remember(tokens)
  }

  /** Sends the person to Google in their browser and waits for the answer on this computer. */
  function consent<T>(extra: Record<string, string>, done: string, use: (answer: URLSearchParams, grant: Record<string, string>) => Promise<T>): Promise<T> {
    cancel?.()
    const state = randomBytes(16).toString('base64url')
    const verifier = randomBytes(32).toString('base64url')
    return new Promise((resolve, reject) => {
      let redirect = ''
      let over = false
      const server = createServer((req, res) => {
        const url = new URL(req.url ?? '/', redirect)
        if (url.pathname !== '/' || over) return void res.writeHead(404).end()
        const say = (text: string) => res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', connection: 'close' }).end(`<!doctype html><title>PixBoard</title><p>${text}`)
        const answer = url.searchParams
        const code = answer.get('code')
        const checked =
          answer.get('state') !== state || !code
            ? Promise.reject(new Error(answer.get('error') ?? 'This answer is not from our sign-in'))
            : use(answer, { grant_type: 'authorization_code', code, code_verifier: verifier, redirect_uri: redirect })
        void checked.then(
          (value) => {
            if (over) return
            say(done)
            finish()
            resolve(value)
          },
          (error) => {
            say('That did not work. Close this tab and try again in PixBoard.')
            fail(error)
          },
        )
      })
      const finish = () => {
        over = true
        clearTimeout(timer)
        server.close()
      }
      const fail = (error: unknown) => {
        finish()
        reject(error)
      }
      const timer = setTimeout(() => fail(new Error('Signing in took too long')), 5 * 60_000)
      cancel = () => fail(new Error('Signing in was cancelled'))

      server.on('error', fail)
      server.listen(0, '127.0.0.1', () => {
        if (over) return void server.close()
        redirect = `http://127.0.0.1:${(server.address() as { port: number }).port}`
        const query = new URLSearchParams({
          client_id: clientId,
          redirect_uri: redirect,
          response_type: 'code',
          code_challenge: createHash('sha256').update(verifier).digest('base64url'),
          code_challenge_method: 'S256',
          state,
          ...extra,
        })
        openBrowser(`https://accounts.google.com/o/oauth2/v2/auth?${query}`).catch(fail)
      })
    })
  }

  const signIn = () =>
    consent({ scope: SCOPE, access_type: 'offline', prompt: 'consent select_account' }, 'You are signed in. You can close this tab and go back to PixBoard.', async (_, grant) => {
      const mine = account
      const { ok, status, tokens } = await ask(grant)
      if (!ok || !tokens.refresh_token) throw new Error(`Google answered ${status} ${tokens.error ?? ''}`)
      if (tokens.scope && !tokens.scope.split(' ').includes(SCOPE)) throw new Error('Access to Drive was not allowed')
      if (mine !== account) throw new Error('Signing in was cancelled')
      account++
      await store.write(tokens.refresh_token)
      return remember(tokens)
    })

  /** Google's own file chooser. PixBoard may read only the file picked, and keeps no key to it. */
  /** Files of other types than these do not show. */
  const pickFile = (types: string) =>
    consent({ scope: PICK_SCOPE, prompt: 'consent', trigger_onepick: 'true', mimetypes: types }, 'You can close this tab and go back to PixBoard.', async (answer, grant) => {
      const id = answer.get('picked_file_ids')?.split(',')[0]
      if (!id) return null
      const { ok, status, tokens } = await ask(grant)
      if (!ok) throw new Error(`Google answered ${status} ${tokens.error ?? ''}`)
      const res = await fetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(id)}?alt=media`, { headers: { authorization: `Bearer ${tokens.access_token}` } })
      if (!res.ok) throw new Error(`Google Drive answered ${res.status}`)
      return res.text()
    })

  /** A new file in the person's Drive. The same narrow scope as picking: PixBoard reaches only files it made or was given. */
  const saveFile = (name: string, text: string, type: string) =>
    consent({ scope: PICK_SCOPE, prompt: 'consent select_account' }, 'Saving to your Drive. You can close this tab and go back to PixBoard.', async (_, grant) => {
      const { ok, status, tokens } = await ask(grant)
      if (!ok) throw new Error(`Google answered ${status} ${tokens.error ?? ''}`)
      const edge = randomBytes(16).toString('hex')
      const part = (kind: string, body: string) => `--${edge}\r\ncontent-type: ${kind}; charset=utf-8\r\n\r\n${body}\r\n`
      const res = await fetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart', {
        method: 'POST',
        headers: { authorization: `Bearer ${tokens.access_token}`, 'content-type': `multipart/related; boundary=${edge}` },
        body: `${part('application/json', JSON.stringify({ name, mimeType: type }))}${part(type, text)}--${edge}--`,
      })
      if (!res.ok) throw new Error(`Google Drive answered ${res.status}`)
    })

  return {
    signIn,
    pickFile,
    saveFile,
    async token(_email, refused) {
      if (refused && cached?.token === refused) cached = undefined
      if (cached && Date.now() < cached.until) return cached.token
      return (refreshing ??= refresh().finally(() => (refreshing = undefined)))
    },
    async signOut() {
      cancel?.()
      account++
      cached = undefined
      await store.clear()
    },
  }
}
