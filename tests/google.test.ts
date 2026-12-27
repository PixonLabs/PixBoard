import { createHash } from 'node:crypto'
import { expect, it } from 'vitest'
import { desktopGoogle } from '../src/desktop/google'

/** The sign-in with a pretend Google and a pretend browser that answers this computer. */
function setup({ state, picked = '' }: { state?: string; picked?: string } = {}) {
  const asked: URLSearchParams[] = []
  let key: string | null = null
  let page: Promise<string> | undefined
  let opened: URL | undefined
  let answer: () => Promise<Response> = async () => Response.json({ access_token: `access-${asked.length}`, expires_in: 3600, refresh_token: 'lasting' })
  const google = desktopGoogle({
    clientId: 'id',
    clientSecret: 'secret',
    fetch: async (_, init) => {
      asked.push(new URLSearchParams((init?.body ?? '') as string))
      return answer()
    },
    store: {
      read: async () => key,
      write: async (next) => void (key = next),
      clear: async () => void (key = null),
    },
    async openBrowser(url) {
      opened = new URL(url)
      const back = opened.searchParams.get('redirect_uri')!
      page = (async () => {
        expect((await fetch(`${back}/favicon.ico`)).status).toBe(404)
        return (await fetch(`${back}/?code=the-code&state=${state ?? opened!.searchParams.get('state')}${picked}`)).text()
      })()
    },
  })
  return {
    google,
    asked,
    key: () => key,
    page: () => page!,
    opened: () => opened!,
    answers: (next: typeof answer) => (answer = next),
  }
}

it('signs in with PKCE and keeps the lasting key', async () => {
  const t = setup()
  expect(await t.google.signIn()).toBe('access-1')
  expect(await t.page()).toContain('You are signed in.')
  const asked = Object.fromEntries(t.asked[0]!)
  const url = t.opened().searchParams
  expect(asked).toMatchObject({ grant_type: 'authorization_code', code: 'the-code', client_secret: 'secret', redirect_uri: url.get('redirect_uri') })
  expect(url.get('code_challenge')).toBe(createHash('sha256').update(asked.code_verifier!).digest('base64url'))
  expect(url.get('scope')).toBe('https://www.googleapis.com/auth/drive.appdata')
  expect(t.key()).toBe('lasting')
  // Kept in memory until Google refuses it.
  expect(await t.google.token('a@b.c')).toBe('access-1')
  expect(t.asked).toHaveLength(1)
})

it('refuses an answer to another sign-in', async () => {
  const t = setup({ state: 'someone-else' })
  await expect(t.google.signIn()).rejects.toThrow()
  expect(await t.page()).toContain('did not work')
  expect(t.asked).toHaveLength(0)
  expect(t.key()).toBeNull()
})

it('gets a new token once for everyone who asks, and drops a key that no longer works', async () => {
  const t = setup()
  await t.google.signIn()
  const [one, two] = await Promise.all([t.google.token('a@b.c', 'access-1'), t.google.token('a@b.c', 'access-1')])
  expect([one, two]).toEqual(['access-2', 'access-2'])
  expect(t.asked[1]!.get('refresh_token')).toBe('lasting')

  t.answers(async () => {
    throw new TypeError('offline')
  })
  await expect(t.google.token('a@b.c', 'access-2')).rejects.toThrow('offline')
  expect(t.key()).toBe('lasting')

  t.answers(async () => Response.json({ error: 'invalid_grant' }, { status: 400 }))
  expect(await t.google.token('a@b.c')).toBeNull()
  expect(t.key()).toBeNull()
  expect(await t.google.token('a@b.c')).toBeNull()
})

it('forgets the account when signing out, and a second sign-in cancels the first', async () => {
  const t = setup()
  const first = t.google.signIn()
  const cancelled = expect(first).rejects.toThrow('cancelled')
  await t.google.signIn()
  await cancelled
  await t.google.signOut('a@b.c')
  expect(t.key()).toBeNull()
  expect(await t.google.token('a@b.c')).toBeNull()
})

it('reads the one file the person picks in Drive, and keeps no key from it', async () => {
  const t = setup({ picked: '&picked_file_ids=abc' })
  // The same stand-in answers the token and the download.
  expect(await t.google.pickFile('application/json')).toContain('access_token')
  const url = t.opened().searchParams
  expect([url.get('scope'), url.get('trigger_onepick'), url.get('access_type')]).toEqual(['https://www.googleapis.com/auth/drive.file', 'true', null])
  expect(t.key()).toBeNull()
  expect(url.get('mimetypes')).toBe('application/json')
  expect(await setup().google.pickFile('application/json')).toBeNull()
})

it('puts an exported file in Drive with the same narrow scope', async () => {
  const t = setup()
  await t.google.saveFile('Shop.pixboard.json', '{"pixboard":1}', 'application/json')
  expect(t.opened().searchParams.get('scope')).toBe('https://www.googleapis.com/auth/drive.file')
  expect(t.key()).toBeNull()
})
