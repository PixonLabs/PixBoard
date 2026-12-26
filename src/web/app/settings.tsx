import { useState, type ReactNode } from 'react'
import { Link } from 'wouter'
import { google } from '../platform/google'
import { onDevice } from '../platform/server'
import { changesOf, history, updater, version, type Updater } from '../platform/updates'
import { debugOn } from '../debug/log'
import { Back } from '../ui/icons'
import { ai } from '../platform/ai'
import { useDeveloper } from './developer'
import { Models, useModels } from './models'
import { Ratings } from './ratings'
import { Storage } from './storage'
import { LOOKS, useClearness, useLook } from './theme'

type Step =
  | { at: 'idle' | 'checking' | 'latest' }
  | { at: 'available' | 'downloading' | 'ready' | 'installing'; next: string; changes: string[]; percent: number }
  | { at: 'failed'; doing: string; why?: string }

function Changes({ list }: { list: string[] }) {
  return (
    <ul className="flex list-disc flex-col gap-1 ps-5 text-soft">
      {list.map((change) => (
        <li key={change}>{change}</li>
      ))}
    </ul>
  )
}

function Update({ updater }: { updater: Updater }) {
  const [step, setStep] = useState<Step>({ at: 'idle' })
  const busy = step.at === 'checking' || step.at === 'downloading' || step.at === 'installing'
  const check = async () => {
    try {
      setStep({ at: 'checking' })
      const next = await updater.check()
      setStep(next ? { at: 'available', next, changes: await changesOf(next), percent: 0 } : { at: 'latest' })
    } catch (error) {
      console.error(error)
      setStep({ at: 'failed', doing: 'check for' })
    }
  }
  const download = async (found: { next: string; changes: string[] }) => {
    try {
      setStep({ ...found, at: 'downloading', percent: 0 })
      await updater.download((percent) => setStep({ ...found, at: 'downloading', percent }))
      setStep({ ...found, at: 'ready', percent: 100 })
    } catch (error) {
      console.error(error)
      setStep({ at: 'failed', doing: 'download' })
    }
  }
  const install = async (found: { next: string; changes: string[] }) => {
    try {
      setStep({ ...found, at: 'installing', percent: 100 })
      await updater.install()
      // Android only opens its own install screen, so the button must work again.
      setStep({ ...found, at: 'ready', percent: 100 })
    } catch (error) {
      console.error(error)
      // The desktop window puts its own words in front of the reason.
      const why = String((error as Error).message).replace(/^Error invoking remote method '[^']+': (Error: )?/, '')
      setStep({ at: 'failed', doing: 'install', why })
    }
  }
  const press = step.at === 'available' ? () => download(step) : step.at === 'ready' ? () => install(step) : check
  return (
    <>
      <p role="status" className="text-soft">
        {step.at === 'idle' && 'See if there is a newer PixBoard. Your boards stay as they are.'}
        {step.at === 'checking' && 'Checking for a new version…'}
        {step.at === 'latest' && 'You have the latest version.'}
        {step.at === 'available' && `Version ${step.next} is available.`}
        {step.at === 'downloading' && `Downloading ${step.next}: ${Math.round(step.percent)}%`}
        {step.at === 'ready' && `Version ${step.next} is ready to install.`}
        {step.at === 'installing' && `Installing ${step.next}. Enter your password if asked.`}
        {step.at === 'failed' && `PixBoard could not ${step.doing} the update. ${step.why ?? 'Check your connection and try again.'}`}
      </p>
      {'changes' in step && step.changes.length > 0 && <Changes list={step.changes} />}
      {step.at === 'downloading' && <progress max={100} value={step.percent} aria-label="Download" className="h-2 w-full accent-done" />}
      <button type="button" disabled={busy} onClick={press} className="h-12 self-start rounded-lg bg-accent px-5 font-semibold text-on-accent disabled:opacity-60">
        {step.at === 'available' ? `Update to ${step.next}` : step.at === 'ready' || step.at === 'installing' ? 'Install and restart' : 'Check for updates'}
      </button>
    </>
  )
}

function History() {
  return (
    <ol className="flex max-h-96 flex-col gap-4 overflow-y-auto">
      {history.map((release) => (
        <li key={release.version} className="flex flex-col gap-1.5">
          <h3 className="font-semibold">
            {release.version}
            {release.version === version && <span className="ps-2 font-normal text-soft">This version</span>}
          </h3>
          <Changes list={release.changes} />
        </li>
      ))}
    </ol>
  )
}

const TABS = ['Update', 'Previous versions'] as const

/** The version, with a tab to update and a tab to read what changed. */
function Version() {
  const [tab, setTab] = useState<(typeof TABS)[number]>('Update')
  // The website has nothing to update: it is always the latest.
  if (!updater) return <History />
  return (
    <>
      <div role="tablist" aria-label="Version" className="flex gap-5 border-b border-line">
        {TABS.map((name) => (
          <button key={name} type="button" role="tab" aria-selected={tab === name} onClick={() => setTab(name)} className="-mb-px h-11 border-b-2 border-transparent font-semibold text-soft aria-selected:border-mark aria-selected:text-ink">
            {name}
          </button>
        ))}
      </div>
      {/* Both stay in place, so a download goes on while the other tab is open. */}
      <div role="tabpanel" aria-label="Update" hidden={tab !== 'Update'} className="flex flex-col gap-4 [&[hidden]]:hidden">
        <Update updater={updater} />
      </div>
      <div role="tabpanel" aria-label="Previous versions" hidden={tab !== 'Previous versions'}>
        <History />
      </div>
    </>
  )
}

/** How see-through the panels are. */
function Glass() {
  const [clear, setClear] = useClearness()
  return (
    <label className="flex flex-col gap-3">
      <span className="flex justify-between gap-3">
        Panel transparency
        <output className="text-soft">{clear}%</output>
      </span>
      <input type="range" min={0} max={100} step={5} value={clear} onChange={(e) => setClear(Number(e.target.value))} className="h-11 w-full accent-mark" />
    </label>
  )
}

/** Which look the app wears, and what that look lets you adjust. */
function Appearance() {
  const [look, setLook] = useLook()
  return (
    <>
      <fieldset className="grid grid-cols-3 gap-2">
        <legend className="sr-only">Look</legend>
        {LOOKS.map(({ id, name, swatch }) => (
          <label key={id} className="flex cursor-pointer flex-col items-center gap-2 rounded-2xl border-2 border-line p-2 text-center has-checked:border-mark has-focus-visible:outline-3 has-focus-visible:outline-[#2f7dd1]">
            <input type="radio" name="look" checked={look === id} onChange={() => setLook(id)} className="sr-only" />
            <span aria-hidden className="h-12 w-full rounded-xl border border-line" style={{ background: swatch }} />
            {name}
          </label>
        ))}
      </fieldset>
      {look === 'glass' && <Glass />}
    </>
  )
}

const card = 'glass flex flex-col gap-4 p-[22px] max-md:p-[18px]'

function Row({ to, title, children }: { to: string; title: string; children: ReactNode }) {
  return (
    <Link href={to} className="glass flex min-h-[76px] items-center gap-3 px-[22px] py-3 max-md:px-[18px]">
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="text-[19px] font-semibold">{title}</span>
        <span className="text-soft wrap-anywhere">{children}</span>
      </span>
      <span aria-hidden className="rotate-180 text-soft rtl:rotate-0">
        <Back size={20} />
      </span>
    </Link>
  )
}

/** The sub-menus, each on its own screen. */
function Menu() {
  const developer = useDeveloper()
  const [look] = useLook()
  const models = useModels().data
  const inUse = models?.find((m) => m.enabled !== false)
  return (
    <nav aria-label="Settings" className="flex flex-col gap-3">
      <Row to="/settings/appearance" title="Appearance">
        {LOOKS.find((l) => l.id === look)?.name}
      </Row>
      {onDevice && (
        <Row to="/settings/boards" title={google ? 'Account and boards' : 'Where boards are saved'}>
          {google ? 'Google account and where boards are saved' : 'This device'}
        </Row>
      )}
      {ai && (
        <Row to="/settings/models" title="AI models">
          {inUse ? `${inUse.name} in use` : 'Add the models you use'}
        </Row>
      )}
      {ai && (
        <Row to="/settings/memory" title="What the AI remembers">
          Your ratings of its answers
        </Row>
      )}
      <Row to="/settings/version" title="Version">
        {version}
      </Row>
      {developer && (
        <Row to="/developer" title="Developer options">
          Self-test and debug log. Debug mode is {debugOn() ? 'on' : 'off'}.
        </Row>
      )}
    </nav>
  )
}

export function Settings({ page }: { page?: string }) {
  const [title, body] =
    page === 'appearance'
      ? ['Appearance', <div className={card}><Appearance /></div>]
      : page === 'boards' && onDevice
        ? [google ? 'Account and boards' : 'Boards', <Storage card={card} />]
        : page === 'models' && ai
          ? ['AI models', <div className={card}><Models /></div>]
          : page === 'memory' && ai
            ? ['What the AI remembers', <div className={card}><Ratings /></div>]
            : page === 'version'
              ? [`Version ${version}`, <div className={card}><Version /></div>]
              : ['Settings', <Menu />]
  const sub = title !== 'Settings'
  return (
    <main className="mx-auto flex w-full max-w-[760px] min-[1600px]:[zoom:1.25] flex-col gap-5 px-10 pt-8 pb-14 max-md:gap-4 max-md:px-5 max-md:pt-[max(1.25rem,env(safe-area-inset-top))] max-md:text-base">
      <div className="flex items-center gap-1">
        {/* The menu's own way back is the sidebar, which a phone does not have. */}
        <Link href={sub ? '/settings' : '/'} aria-label={sub ? 'Back to Settings' : 'Home'} className={`-ms-2.5 grid size-11 flex-none place-items-center ${sub ? '' : 'md:hidden'}`}>
          <Back size={22} />
        </Link>
        <h1 className="text-[34px] leading-tight font-bold tracking-tight max-md:text-[28px]">{title}</h1>
      </div>
      {body}
    </main>
  )
}
