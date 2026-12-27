// The only file that knows where in the cloud things go: compressed texts in Drive's hidden app folder.
const API = 'https://www.googleapis.com'
const BOARDS = 'pixboard.json.gz'
/** A file of its own, so an older app reads the boards as before. */
export const MODELS = 'pixboard-models.json.gz'

export class SignInNeeded extends Error {}
export class Unreadable extends Error {
  constructor() {
    super("The boards in Google Drive can't be read. PixBoard left them as they are.")
  }
}

const bearer = (token: string) => ({ authorization: `Bearer ${token}` })

async function ok(res: Response): Promise<Response> {
  if (!res.ok) throw new Error(`Google Drive answered ${res.status}: ${await res.text()}`)
  return res
}

/** The person behind a token. */
export async function whoIs(token: string): Promise<{ name: string; email: string }> {
  const res = await ok(await fetch(`${API}/drive/v3/about?fields=user(displayName,emailAddress)`, { headers: bearer(token) }))
  const { user } = (await res.json()) as { user: { displayName: string; emailAddress: string } }
  return { name: user.displayName, email: user.emailAddress }
}

export function drive(token: (refused?: string) => Promise<string | null>, name = BOARDS) {
  async function request(path: string, init: RequestInit = {}): Promise<Response> {
    let refused: string | undefined
    for (let tries = 0; tries < 2; tries++) {
      const t = await token(refused)
      if (!t) break
      const res = await fetch(API + path, { ...init, cache: 'no-store', headers: { ...init.headers, ...bearer(t) } })
      if (res.status !== 401) return ok(res)
      refused = t
    }
    throw new SignInNeeded()
  }

  /** The oldest one, so two devices that make the file at once still agree. */
  async function find(): Promise<string | undefined> {
    const query = new URLSearchParams({ spaces: 'appDataFolder', q: `name='${name}'`, orderBy: 'createdTime', pageSize: '1', fields: 'files(id)' })
    return ((await (await request(`/drive/v3/files?${query}`)).json()) as { files: { id: string }[] }).files[0]?.id
  }

  return {
    /** Deletes the copy for good. Only ever one of PixBoard's own, in its hidden folder. */
    async remove(): Promise<void> {
      const id = await find()
      if (id) await request(`/drive/v3/files/${id}`, { method: 'DELETE' })
    },

    /** Null when there is nothing there yet. */
    async read(): Promise<string | null> {
      const id = await find()
      if (!id) return null
      const bytes = await (await request(`/drive/v3/files/${id}?alt=media`)).arrayBuffer()
      if (!bytes.byteLength) return null
      try {
        return await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'))).text()
      } catch {
        throw new Unreadable()
      }
    },

    async write(text: string): Promise<void> {
      let id = await find()
      if (!id) {
        const made = await request('/drive/v3/files', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ name, parents: ['appDataFolder'] }),
        })
        id = ((await made.json()) as { id: string }).id
      }
      const bytes = await new Response(new Blob([text]).stream().pipeThrough(new CompressionStream('gzip'))).arrayBuffer()
      // shortcut: Drive's simple upload takes 5 MB, compressed. Use a resumable upload beyond that.
      await request(`/upload/drive/v3/files/${id}?uploadType=media`, { method: 'PATCH', headers: { 'content-type': 'application/gzip' }, body: bytes })
    },
  }
}
