import { useEffect, useState } from 'react'
import { Link, Redirect } from 'wouter'
import { api } from '../api'
import { auth } from '../auth'
import { clearLog, debugOn, readLog, setDebug } from '../debug/log'
import { selfTest } from '../debug/self-test'
import { google } from '../platform/google'
import { onDevice } from '../platform/server'
import { updater, version } from '../platform/updates'
import { Back } from '../ui/icons'
import { mayDevelop } from './owner'
import { useStorage } from './sync'

// The installed apps never ask the website who is signed in.
const useSiteEmail = onDevice ? () => undefined : () => auth.useSession().data?.user.email

/** Whether to offer the developer options. Undefined while that is being worked out. */
export function useDeveloper() {
  const site = useSiteEmail()
  const drive = useStorage().account?.email
  const [allowed, setAllowed] = useState<boolean>()
  useEffect(() => {
    void mayDevelop(site ?? drive).then((yes) => {
      // Nobody else can reach the switch, so nothing may stay recording.
      if (!yes) setDebug(false)
      setAllowed(yes)
    })
  }, [site, drive])
  return allowed
}

const card = 'glass flex flex-col gap-4 p-[22px] max-md:p-[18px]'
const button = 'h-12 rounded-lg border border-line px-5 font-semibold disabled:opacity-60'

export function Developer() {
  const allowed = useDeveloper()
  const { place, status, account } = useStorage()
  const [on, setOn] = useState(debugOn)
  const [log, setLog] = useState(readLog)
  const [report, setReport] = useState('')
  const [testing, setTesting] = useState(false)
  const [copied, setCopied] = useState('')
  if (allowed === false) return <Redirect to="/settings" />
  if (!allowed) return null

  const test = async () => {
    setTesting(true)
    setReport(
      await selfTest({
        Version: () => `${version}, ${onDevice ? 'installed app' : 'website'}, ${navigator.userAgent}`,
        Boards: async () => `${(await api.boards()).length} load`,
        Storage: async () => {
          const { usage = 0, quota = 0 } = await navigator.storage.estimate()
          return `${(usage / 1e6).toFixed(1)} MB used of ${(quota / 1e9).toFixed(1)} GB`
        },
        'Google sign-in': () => (!google ? 'not in this build' : account ? 'signed in' : 'not signed in'),
        'Boards saved in': () => (place === 'drive' ? `Google Drive. ${status}` : 'this device'),
        Updates: async () => (updater ? ((await updater.check()) ?? 'latest version') : 'the website is always the latest'),
      }),
    )
    setTesting(false)
    setLog(readLog())
  }
  const copy = () =>
    navigator.clipboard
      .writeText([report, ...log].filter(Boolean).join('\n'))
      .then(() => setCopied('Copied.'))
      .catch((error: Error) => setCopied(`Could not copy (${error.message}).`))

  return (
    <main className="flex max-w-[640px] flex-col gap-5 px-10 pt-8 pb-14 max-md:gap-4 max-md:px-5 max-md:pt-[max(1.25rem,env(safe-area-inset-top))] max-md:text-base">
      <div className="flex items-center gap-1">
        <Link href="/settings" aria-label="Settings" className="-ms-2.5 grid size-11 place-items-center">
          <Back size={22} />
        </Link>
        <h1 className="text-[34px] leading-tight font-bold tracking-tight max-md:text-[28px]">Developer options</h1>
      </div>
      <section className={card}>
        <label className="flex cursor-pointer items-center justify-between gap-3">
          <span className="flex flex-col gap-1">
            <span className="text-[19px] font-semibold">Debug mode</span>
            <span className="text-soft">Records errors and requests on this device. Nothing is sent anywhere.</span>
          </span>
          <input
            type="checkbox"
            role="switch"
            checked={on}
            onChange={(e) => {
              setDebug(e.target.checked)
              setOn(e.target.checked)
            }}
            className="size-6 flex-none accent-mark"
          />
        </label>
      </section>
      <section aria-labelledby="test" className={card}>
        <h2 id="test" className="text-[19px] font-semibold">
          Self-test
        </h2>
        <button type="button" disabled={testing} onClick={() => void test()} className="h-12 self-start rounded-lg bg-accent px-5 font-semibold text-on-accent disabled:opacity-60">
          {testing ? 'Testing…' : 'Run self-test'}
        </button>
        {report && <pre className="overflow-x-auto font-mono text-xs whitespace-pre-wrap">{report}</pre>}
      </section>
      <section aria-labelledby="log" className={card}>
        <h2 id="log" className="text-[19px] font-semibold">
          Debug log
        </h2>
        {log.length ? (
          <pre tabIndex={0} aria-labelledby="log" className="max-h-96 overflow-auto font-mono text-xs break-words whitespace-pre-wrap">
            {log.join('\n')}
          </pre>
        ) : (
          <p className="text-soft">{on ? 'Nothing recorded yet.' : 'Turn on debug mode to start recording.'}</p>
        )}
        <div className="flex flex-wrap items-center gap-3">
          <button type="button" disabled={!log.length && !report} onClick={() => void copy()} className={button}>
            Copy
          </button>
          <button
            type="button"
            disabled={!log.length}
            onClick={() => {
              clearLog()
              setLog([])
            }}
            className={button}
          >
            Clear
          </button>
          <span role="status" className="text-soft">
            {copied}
          </span>
        </div>
      </section>
    </main>
  )
}
