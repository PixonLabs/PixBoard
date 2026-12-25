import { useState } from 'react'
import { Link } from 'wouter'
import { onDevice } from '../platform/server'
import { updater, version, type Updater } from '../platform/updates'
import { Back } from '../ui/icons'
import { useClearness } from './theme'

type Step = { at: 'idle' | 'checking' | 'latest' } | { at: 'downloading' | 'ready'; next: string; percent: number } | { at: 'failed'; doing: string }

function Update({ updater }: { updater: Updater }) {
  const [step, setStep] = useState<Step>({ at: 'idle' })
  const busy = step.at === 'checking' || step.at === 'downloading'
  const install = () => updater.install().catch(() => setStep({ at: 'failed', doing: 'install' }))
  const update = async () => {
    let doing = 'check for'
    try {
      setStep({ at: 'checking' })
      const next = await updater.check()
      if (!next) return setStep({ at: 'latest' })
      doing = 'download'
      setStep({ at: 'downloading', next, percent: 0 })
      await updater.download((percent) => setStep({ at: 'downloading', next, percent }))
      setStep({ at: 'ready', next, percent: 100 })
    } catch (error) {
      console.error(error)
      setStep({ at: 'failed', doing })
    }
  }
  return (
    <>
      <p role="status" className="text-soft">
        {step.at === 'idle' && 'Get the latest version of PixBoard. Your boards stay as they are.'}
        {step.at === 'checking' && 'Checking for a new version…'}
        {step.at === 'latest' && 'You have the latest version.'}
        {step.at === 'downloading' && `Downloading ${step.next}: ${Math.round(step.percent)}%`}
        {step.at === 'ready' && `Version ${step.next} is ready to install.`}
        {step.at === 'failed' && `PixBoard could not ${step.doing} the update. Check your connection and try again.`}
      </p>
      {step.at === 'downloading' && <progress max={100} value={step.percent} aria-label="Download" className="h-2 w-full accent-done" />}
      <button type="button" disabled={busy} onClick={step.at === 'ready' ? install : update} className="h-12 self-start rounded-lg bg-accent px-5 font-semibold text-on-accent disabled:opacity-60">
        {step.at === 'ready' ? 'Install and restart' : 'Update version'}
      </button>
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

export function Settings() {
  const card = 'glass flex flex-col gap-4 p-[22px] max-md:p-[18px]'
  return (
    <main className="flex max-w-[640px] flex-col gap-5 px-10 pt-8 pb-14 max-md:gap-4 max-md:px-5 max-md:pt-[max(1.25rem,env(safe-area-inset-top))] max-md:text-base">
      <div className="flex items-center gap-1">
        <Link href="/" aria-label="All boards" className="-ms-2.5 grid size-11 place-items-center md:hidden">
          <Back size={22} />
        </Link>
        <h1 className="text-[34px] leading-tight font-bold tracking-tight max-md:text-[28px]">Settings</h1>
      </div>
      <section aria-labelledby="look" className={card}>
        <h2 id="look" className="text-[19px] font-semibold">
          Appearance
        </h2>
        <Glass />
      </section>
      <section aria-labelledby="version" className={card}>
        <h2 id="version" className="flex items-baseline justify-between gap-3 text-[19px] font-semibold">
          Version
          <span className="font-normal text-soft">{version}</span>
        </h2>
        {updater && <Update updater={updater} />}
      </section>
      {onDevice && (
        <section aria-labelledby="boards" className={card}>
          <h2 id="boards" className="text-[19px] font-semibold">
            Your boards
          </h2>
          <p className="text-soft">They are saved only on this device. Uninstalling PixBoard can delete them.</p>
        </section>
      )}
    </main>
  )
}
