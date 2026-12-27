// The installed apps' network rules: a header in the desktop window, a meta tag in the device build.
// A meta tag cannot hold frame-ancestors, so the window adds that itself.
/** Where exchange rates come from, see rates.ts. */
export const RATES_HOST = 'https://open.er-api.com'

export const CSP = [
  "default-src 'self'",
  "script-src 'self' 'wasm-unsafe-eval'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  // GitHub tells what a newer version changes. Google holds the boards in the person's Drive. The last gives exchange rates.
  `connect-src 'self' data: https://api.github.com https://www.googleapis.com ${RATES_HOST}`,
  "object-src 'none'",
  "base-uri 'none'",
]
