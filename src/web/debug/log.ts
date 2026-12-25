// The debug log: errors and requests, kept on this device. Nothing is recorded while debug mode is off.
const ON = 'debug'
const LOG = 'debug-log'
const MAX = 200

export const debugOn = () => localStorage.getItem(ON) === 'on'

export const setDebug = (on: boolean) => localStorage.setItem(ON, on ? 'on' : 'off')

export const readLog = (): string[] => JSON.parse(localStorage.getItem(LOG) ?? '[]')

export const clearLog = () => localStorage.removeItem(LOG)

export function note(kind: string, ...what: unknown[]) {
  if (!debugOn()) return
  const text = what.map((part) => (part instanceof Error ? `${part.message}\n${part.stack ?? ''}` : String(part))).join(' ')
  const line = `${new Date().toLocaleString('sv')} ${kind} ${text.slice(0, 1000)}`
  try {
    localStorage.setItem(LOG, JSON.stringify([...readLog(), line].slice(-MAX)))
  } catch {
    // A full device must not turn logging into another error.
  }
}

/** Records crashes and everything the app reports to the console as wrong. */
export function watchErrors() {
  window.addEventListener('error', (e) => note('crash', e.error ?? e.message))
  window.addEventListener('unhandledrejection', (e) => note('crash', e.reason))
  for (const level of ['error', 'warn'] as const) {
    const print = console[level]
    console[level] = (...what: unknown[]) => {
      note(level, ...what)
      print(...what)
    }
  }
}
