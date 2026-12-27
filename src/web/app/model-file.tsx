import { useRef, useState } from 'react'
import { BadFile, planImport, readModelFile, writeModelFile, type ModelList, type Plan } from '../../shared/ai-file'
import { ai, importModels } from '../platform/ai'
import { onAndroid as android, saveText } from '../platform/export-file'
import { pickDriveFile, saveDriveFile } from '../platform/google'
import { Panel } from '../ui/overlays'

const main = 'h-11 rounded-full bg-accent px-5 font-semibold text-on-accent'
const other = 'h-11 rounded-full border border-line px-5 font-semibold'
const title = (text: string) => <h2 className="text-xl font-semibold">{text}</h2>
const plain = (error: unknown) => (error as Error).message.replace(/^Error invoking remote method '[^']*': (Error: )?/, '')

function Export({ onClose, onDone }: { onClose(): void; onDone(note: string): void }) {
  const [keys, setKeys] = useState(true)
  const [error, setError] = useState('')
  const [waiting, setWaiting] = useState(false)
  const save = async (toDrive = false) => {
    setError('')
    setWaiting(toDrive)
    try {
      const file = writeModelFile(await ai!.export(), keys)
      if (toDrive) await saveDriveFile!('pixboard-ai-models.md', file, 'text/markdown')
      else if (!(await saveText('pixboard-ai-models.md', file))) return
      onClose()
      // Linux and Windows don't say whether the person saved a download or cancelled it.
      if (toDrive) onDone('Saved the model list to Google Drive.')
      else if (android) onDone('Saved the model list.')
    } catch (failed) {
      setError(plain(failed))
      setWaiting(false)
    }
  }
  return (
    <Panel label="Export models" onClose={onClose} head={title('Export models')}>
      <label className="flex items-center gap-3 rounded-2xl border border-line p-3">
        <input type="checkbox" role="switch" checked={keys} onChange={(e) => setKeys(e.target.checked)} className="size-5 flex-none accent-mark" />
        <span className="font-semibold">Include API keys</span>
      </label>
      <p className="text-soft">
        {keys ? 'Warning: the keys are saved as plain text. Anyone who gets the file can use them.' : 'Without keys, an import skips every model until you fill the keys in.'}
      </p>
      {error && <p role="alert">{error}</p>}
      {waiting && <p role="status">Allow access in your browser to save to Google Drive…</p>}
      <div className="flex flex-wrap gap-3">
        <button type="button" className={main} onClick={() => void save()}>
          {saveDriveFile ? 'To this device' : 'Save file…'}
        </button>
        {saveDriveFile && (
          <button type="button" className={other} disabled={waiting} onClick={() => void save(true)}>
            To Google Drive
          </button>
        )}
      </div>
    </Panel>
  )
}

function Names({ label, rows }: { label: string; rows: string[] }) {
  return (
    <section>
      <h3 className="font-semibold">
        {label} ({rows.length})
      </h3>
      <ul className="text-soft wrap-anywhere">
        {rows.map((row) => (
          <li key={row}>{row}</li>
        ))}
      </ul>
    </section>
  )
}

function Import({ onClose, onDone }: { onClose(): void; onDone(note: string): void }) {
  const chooser = useRef<HTMLInputElement>(null)
  const [found, setFound] = useState<{ file: ModelList; plan: Plan }>()
  const [error, setError] = useState('')
  const [waiting, setWaiting] = useState(false)
  const read = async (text: () => Promise<string | null>) => {
    setError('')
    setFound(undefined)
    try {
      const got = await text()
      if (got === null) return
      const file = readModelFile(got)
      setFound({ file, plan: planImport(file, await ai!.export()) })
    } catch (failed) {
      setError(failed instanceof BadFile ? `${failed.message} Nothing was changed.` : `Could not read the file: ${plain(failed)}`)
    }
  }
  const fromDrive = async () => {
    setWaiting(true)
    await read(() => pickDriveFile!('text/markdown,text/x-markdown,text/plain'))
    setWaiting(false)
  }
  const confirm = async () => {
    try {
      // Planned again, in case the list changed while the preview was open.
      const plan = planImport(found!.file, await ai!.export())
      await importModels(plan.all, [...plan.added, ...plan.updated].map((m) => m.id))
      onClose()
      onDone(`Imported: ${plan.added.length} added, ${plan.updated.length} updated.`)
    } catch (failed) {
      setError(plain(failed))
    }
  }
  const row = (m: Plan['all'][number]) => `${m.name}: ${m.model} (${new URL(m.url).hostname})`
  const changes = found ? found.plan.added.length + found.plan.updated.length : 0
  return (
    <Panel label="Import models" onClose={onClose} head={title('Import models')}>
      <p className="flex items-center gap-3 rounded-2xl border border-line p-3">
        <span aria-hidden="true" className="grid size-7 flex-none place-items-center rounded-full border border-ink font-bold">
          ?
        </span>
        Models without an API key won't be imported.
      </p>
      <input
        ref={chooser}
        type="file"
        aria-label="Model list file"
        // Android greys out .md files when a type is asked for.
        accept={android ? undefined : '.md,text/markdown'}
        hidden
        onChange={(e) => {
          const file = e.target.files?.[0]
          e.target.value = ''
          if (!file) return
          void read(async () => {
            if (file.size > 1_000_000) throw new BadFile('This file is too big for a model list.')
            return file.text()
          })
        }}
      />
      <div className="flex flex-wrap gap-3">
        <button type="button" className={found ? other : main} onClick={() => chooser.current!.click()}>
          {android ? 'Choose a file' : 'From this device'}
        </button>
        {pickDriveFile && (
          <button type="button" className={other} disabled={waiting} onClick={() => void fromDrive()}>
            From Google Drive
          </button>
        )}
      </div>
      {android && <p className="text-sm text-soft">From your phone or Google Drive.</p>}
      {waiting && <p role="status">Waiting for you to pick the file in your browser…</p>}
      {error && <p role="alert">{error}</p>}
      {found && (
        <>
          <Names label="Added" rows={found.plan.added.map(row)} />
          <Names label="Updated" rows={found.plan.updated.map(row)} />
          <Names label="Skipped" rows={found.plan.skipped.map((s) => `${s.what} (${s.why})`)} />
          <button type="button" className={`${main} disabled:opacity-50`} disabled={!changes} onClick={() => void confirm()}>
            {changes ? 'Import' : 'Nothing to import'}
          </button>
        </>
      )}
    </Panel>
  )
}

/** Carries the model list to and from a file. */
export function ModelFiles({ onDone }: { onDone(note: string): void }) {
  const [open, setOpen] = useState<'import' | 'export'>()
  const close = () => setOpen(undefined)
  return (
    <div className="flex flex-wrap gap-3">
      <button type="button" className={other} onClick={() => setOpen('import')}>
        Import…
      </button>
      <button type="button" className={other} onClick={() => setOpen('export')}>
        Export…
      </button>
      {open === 'import' && <Import onClose={close} onDone={onDone} />}
      {open === 'export' && <Export onClose={close} onDone={onDone} />}
    </div>
  )
}
