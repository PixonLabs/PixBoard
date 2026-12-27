// Which addresses PixBoard reads for an app. WebSource.java holds the same rules for Android.

/** The address as it will be read, or undefined when PixBoard must not read it. */
export function sourceUrl(text: string): string | undefined {
  // URL quietly drops tabs and empty "#", and reads "\" as "/": refuse them, so what is shown is what is read.
  if (typeof text !== 'string' || /[\s\x00-\x1f\x7f\\#]/.test(text)) return
  let url: URL
  try {
    url = new URL(text)
  } catch {
    return
  }
  if (url.protocol !== 'https:' || url.username || url.password || url.port || url.href.length > 500 || text.length > 500) return
  // The last part starts with a letter, so no form of IP address passes.
  if (!/^([a-z0-9-]+\.)+[a-z][a-z0-9-]*$/.test(url.hostname) || /(^|\.)(localhost|local|internal|lan|home\.arpa)$/.test(url.hostname)) return
  return url.href
}

function publicV4([a, b, c]: number[]): boolean {
  if (a === 0 || a === 10 || a === 127 || a! >= 224) return false
  if ((a === 100 && b! >= 64 && b! < 128) || (a === 169 && b === 254) || (a === 172 && b! >= 16 && b! < 32)) return false
  if (a === 192 && (b === 168 || (b === 0 && (c === 0 || c === 2)) || (b === 88 && c === 99))) return false
  return !((a === 198 && (b === 18 || b === 19 || (b === 51 && c === 100))) || (a === 203 && b === 0 && c === 113))
}

/** True only for an address out on the internet, never this device or a home or office network. */
export function isPublic(ip: string): boolean {
  if (/^(\d{1,3}\.){3}\d{1,3}$/.test(ip)) {
    const parts = ip.split('.')
    return parts.every((p) => String(Number(p)) === p && Number(p) < 256) && publicV4(parts.map(Number))
  }
  if (!/^[0-9a-f:.]+$/i.test(ip)) return false
  let host: string
  try {
    // URL checks an IPv6 address and writes it one way: hex groups, one "::".
    host = new URL(`http://[${ip}]`).hostname.slice(1, -1)
  } catch {
    return false
  }
  const [head, tail] = host.split('::').map((half) => (half ? half.split(':').map((g) => parseInt(g, 16)) : []))
  const g = tail ? [...head!, ...Array<number>(8 - head!.length - tail.length).fill(0), ...tail] : head!
  const v4 = () => publicV4([g[6]! >> 8, g[6]! & 255, g[7]! >> 8, g[7]! & 255])
  // IPv4 written as IPv6, and NAT64, which phone networks use to reach IPv4: judged by the address inside.
  if (g.slice(0, 5).every((x) => x === 0) && g[5] === 0xffff) return v4()
  if (g[0] === 0x64 && g[1] === 0xff9b && g.slice(2, 6).every((x) => x === 0)) return v4()
  // Only 2000::/3 is the open internet, less the ranges kept for tunnels and examples.
  if ((g[0]! & 0xe000) !== 0x2000) return false
  if (g[0] === 0x2001 && (g[1]! < 0x200 || g[1] === 0xdb8)) return false
  return g[0] !== 0x2002 && g[0] !== 0x3ffe && !(g[0] === 0x3fff && g[1]! < 0x1000)
}

/** What an address answered, as a function gets it: data when it is JSON, else the text. */
export function sourceData(text: string): unknown {
  try {
    return JSON.parse(text)
  } catch {
    return text
  }
}
