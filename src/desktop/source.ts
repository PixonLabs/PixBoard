// Reads an app's internet address on Linux and Windows. The same rules as WebSource.java.
import { lookup as dnsLookup } from 'node:dns/promises'
import type { ClientRequest } from 'node:http'
import https from 'node:https'
import type { LookupFunction } from 'node:net'
import { isPublic, sourceUrl } from '../shared/source'

export interface Settings {
  lookup?: (host: string) => Promise<{ address: string; family: number }[]>
  request?: typeof https.request
  /** For the whole read. */
  ms?: number
}

const MOST = 1024 * 1024

// shortcut: no system proxy and only Node's own certificates, move to Electron's net when someone's network needs them (it must still pin the address)
export function desktopSource({ lookup = (host) => dnsLookup(host, { all: true }), request = https.request, ms = 10_000 }: Settings = {}) {
  return (address: string) =>
    new Promise<string>((resolve, reject) => {
      const url = sourceUrl(address)
      if (!url) return reject(new Error('PixBoard cannot read this address'))
      let sent: ClientRequest | undefined
      let over = false
      const fail = (why: string) => {
        over = true
        clearTimeout(timer)
        reject(new Error(why))
        sent?.destroy()
      }
      const timer = setTimeout(() => fail('The address took too long'), ms)
      lookup(new URL(url).hostname).then(
        (found) => {
          if (over) return
          if (!found.length || !found.every((a) => isPublic(a.address))) return fail('The address is not on the public internet')
          // Connects to what was just checked: a second lookup could answer with a home address.
          const pinned: LookupFunction = (_, options, done) => (options.all ? done(null, found) : done(null, found[0]!.address, found[0]!.family))
          const headers = { accept: 'application/json, text/*', 'accept-encoding': 'identity', 'user-agent': 'PixBoard' }
          // agent false: a kept connection would skip the check.
          sent = request(url, { lookup: pinned, agent: false, headers }, (res) => {
            const status = res.statusCode ?? 0
            if (status >= 300 && status < 400) return fail('The address sends you somewhere else')
            if (status !== 200) return fail(`The address answered with error ${status}`)
            if (!/^(text\/[\w.+-]+|application\/([\w.-]+\+)?json)\s*(;|$)/i.test(res.headers['content-type'] ?? '')) return fail('The address did not answer with text or data')
            if ((res.headers['content-encoding'] ?? 'identity') !== 'identity') return fail('The answer is packed in a way PixBoard cannot read')
            const chunks: Buffer[] = []
            let size = 0
            res.on('data', (chunk: Buffer) => {
              size += chunk.length
              if (size > MOST) fail('The answer is too big')
              else if (!over) chunks.push(chunk)
            })
            res.on('error', () => fail('The answer stopped half way'))
            res.on('end', () => {
              clearTimeout(timer)
              // shortcut: read as UTF-8 whatever it says, decode by charset when a real source needs it
              resolve(new TextDecoder().decode(Buffer.concat(chunks)))
            })
          })
          sent.on('error', (error: NodeJS.ErrnoException) => fail(`Could not reach the address (${error.code ?? error.message})`))
          sent.end()
        },
        (error: NodeJS.ErrnoException) => fail(`Could not find the address (${error.code ?? error.message})`),
      )
    })
}
