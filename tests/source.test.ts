import type { ClientRequest, IncomingMessage, RequestOptions } from 'node:http'
import type https from 'node:https'
import { EventEmitter } from 'node:events'
import { PassThrough } from 'node:stream'
import { describe, expect, it } from 'vitest'
import { desktopSource } from '../src/desktop/source'
import { isPublic, sourceUrl } from '../src/shared/source'

it('takes only public https addresses', () => {
  expect(sourceUrl('https://api.example.com/v1/days?year=2027&c=PT')).toBe('https://api.example.com/v1/days?year=2027&c=PT')
  expect(sourceUrl('HTTPS://Example.COM:443')).toBe('https://example.com/')
  expect(sourceUrl('https://bücher.de/x')).toBe('https://xn--bcher-kva.de/x')
  const bad = [
    'http://example.com', 'ftp://example.com', 'example.com', '', 'https://', 'https://user@example.com', 'https://a:b@example.com', 'https://example.com/#', 'https://example.com/#a',
    'https://example.com:8443', 'https://127.0.0.1', 'https://2130706433', 'https://0x7f.0.0.1', 'https://0177.0.0.1', 'https://8.8.8.8', 'https://[::1]', 'https://[2606:4700::1111]',
    'https://localhost', 'https://a.localhost', 'https://printer.local', 'https://db.internal', 'https://nas.lan', 'https://router.home.arpa', 'https://intranet', 'https://example.com./',
    'https://exa\tmple.com', 'https://example.com\\@evil.com', 'https://example.com/a b', `https://example.com/${'a'.repeat(490)}`,
  ]
  for (const text of bad) expect(sourceUrl(text), text).toBeUndefined()
})

it('knows which IP addresses are out on the internet', () => {
  for (const ip of ['8.8.8.8', '100.63.0.1', '100.128.0.1', '172.32.0.1', '192.169.0.1', '223.255.255.255', '2606:4700::1111', '2a00:1450:4003::200e', '::ffff:8.8.8.8', '64:ff9b::808:808'])
    expect(isPublic(ip), ip).toBe(true)
  for (const ip of [
    '0.0.0.0', '10.1.2.3', '127.0.0.1', '100.64.0.1', '169.254.169.254', '172.16.0.1', '172.31.255.255', '192.168.1.1', '192.0.0.1', '192.0.2.1', '198.18.0.1', '198.51.100.1', '203.0.113.1',
    '224.0.0.1', '240.0.0.1', '255.255.255.255', '010.0.0.1', '8.8.8', '::', '::1', '::ffff:127.0.0.1', '::ffff:c0a8:101', '::7f00:1', '64:ff9b::a00:1', '64:ff9b:1::808:808', 'fe80::1',
    'fe80::1%eth0', 'fc00::1', 'fd12:3456::1', 'ff02::1', '2001::1', '2001:db8::1', '2002:7f00:1::', '3fff::1', 'example.com', '', ':::',
  ])
    expect(isPublic(ip), ip).toBe(false)
})

const PUBLIC = { address: '93.184.215.14', family: 4 }

interface Answer {
  status?: number
  headers?: Record<string, string>
  body?: string[]
  /** Never ends. */
  hang?: boolean
}

function setup({ status = 200, headers = { 'content-type': 'application/json; charset=utf-8' }, body = ['{"a":1}'], hang }: Answer = {}, found = [PUBLIC]) {
  const asked: { url: string; options: RequestOptions }[] = []
  let destroyed = false
  const request = ((url: string, options: RequestOptions, answer: (res: IncomingMessage) => void) => {
    asked.push({ url, options })
    const sent = Object.assign(new EventEmitter(), {
      destroy: () => void (destroyed = true),
      end() {
        setImmediate(() => {
          const res = Object.assign(new PassThrough(), { statusCode: status, headers })
          answer(res as unknown as IncomingMessage)
          for (const chunk of body) res.write(chunk)
          if (!hang) res.end()
        })
      },
    })
    return sent as unknown as ClientRequest
  }) as typeof https.request
  return { read: desktopSource({ lookup: async () => found, request, ms: 200 }), asked, destroyed: () => destroyed }
}

describe('reading on the desktop', () => {
  it('gives the text, asking plainly and only the checked address', async () => {
    const t = setup()
    expect(await t.read('https://example.com/days')).toBe('{"a":1}')
    const { url, options } = t.asked[0]!
    expect(url).toBe('https://example.com/days')
    expect(options.headers).toEqual({ accept: 'application/json, text/*', 'accept-encoding': 'identity', 'user-agent': 'PixBoard' })
    expect(options.agent).toBe(false)
    const got: unknown[] = []
    options.lookup!('example.com', {}, (...a) => got.push(a))
    options.lookup!('example.com', { all: true }, (...a) => got.push(a))
    expect(got).toEqual([[null, PUBLIC.address, 4], [null, [PUBLIC]]])
  })

  it('refuses a bad address before looking it up', async () => {
    const t = setup()
    await expect(t.read('http://example.com')).rejects.toThrow('cannot read this address')
    expect(t.asked).toHaveLength(0)
  })

  it('refuses a name with any private address', async () => {
    for (const found of [[{ address: '192.168.1.1', family: 4 }], [PUBLIC, { address: '::1', family: 6 }], []]) {
      const t = setup({}, found)
      await expect(t.read('https://example.com')).rejects.toThrow('not on the public internet')
      expect(t.asked).toHaveLength(0)
    }
  })

  it.each<[string, Answer, string]>([
    ['a redirect', { status: 302, headers: { location: 'https://192.168.1.1/' } }, 'somewhere else'],
    ['an error', { status: 404 }, 'error 404'],
    ['a picture', { headers: { 'content-type': 'image/png' } }, 'text or data'],
    ['no type', { headers: {} }, 'text or data'],
    ['a packed answer', { headers: { 'content-type': 'text/plain', 'content-encoding': 'gzip' } }, 'packed'],
    ['more than 1 MB', { body: ['a'.repeat(1024 * 1024), 'b'] }, 'too big'],
    ['a slow answer', { hang: true }, 'too long'],
  ])('refuses %s', async (_, answer, why) => {
    const t = setup(answer)
    await expect(t.read('https://example.com')).rejects.toThrow(why)
    expect(t.destroyed()).toBe(true)
  })

  it('takes exactly 1 MB of text', async () => {
    const t = setup({ headers: { 'content-type': 'text/csv' }, body: ['a'.repeat(1024 * 1024)] })
    expect(await t.read('https://example.com')).toHaveLength(1024 * 1024)
  })

  it('gives up on a slow lookup, and says why a lookup failed', async () => {
    await expect(desktopSource({ lookup: () => new Promise(() => {}), ms: 20 })('https://example.com')).rejects.toThrow('too long')
    const lost = async () => {
      throw Object.assign(new Error('no'), { code: 'ENOTFOUND' })
    }
    await expect(desktopSource({ lookup: lost })('https://example.com')).rejects.toThrow('ENOTFOUND')
  })
})
