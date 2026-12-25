import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core'
import { changesIn } from '../../shared/changelog'
import type { DesktopBridge } from '../../shared/desktop'
import downloads from '../../shared/downloads.json'
import { isNewer } from '../../shared/version'

export const version = __VERSION__
/** What changed in this version and the ones before it. Built in, so it shows without a connection. */
export const history = __CHANGELOG__

const releases = `https://api.github.com/repos/${downloads.owner}/${downloads.repo}/releases`

/** What a newer version changes. Empty when GitHub can't say, which must not stop an update. */
export async function changesOf(next: string): Promise<string[]> {
  try {
    const res = await fetch(`${releases}/tags/${next}`)
    return res.ok ? changesIn(((await res.json()) as { body?: string }).body ?? '') : []
  } catch {
    return []
  }
}

export interface Updater {
  /** The newer version, or null when this is the latest. */
  check(): Promise<string | null>
  /** Downloads what the last check found. */
  download(tell: (percent: number) => void): Promise<void>
  /** Closes the app and puts the download in place. Android asks the person first. */
  install(): Promise<void>
}

function desktopUpdater(bridge: DesktopBridge): Updater {
  let tell: (percent: number) => void = () => {}
  bridge.onProgress((percent) => tell(percent))
  return {
    check: bridge.check,
    download: (next) => {
      tell = next
      return bridge.download()
    },
    install: bridge.install,
  }
}

/** The Java half is android/app/src/main/java/com/pixonlabs/pixboard/ApkUpdater.java */
interface ApkUpdater {
  download(options: { url: string; sha256: string }): Promise<void>
  install(): Promise<void>
  addListener(event: 'progress', tell: (e: { percent: number }) => void): Promise<PluginListenerHandle>
}
interface Release {
  tag_name: string
  assets: { name: string; browser_download_url: string; digest: string | null }[]
}

function androidUpdater(): Updater {
  const plugin = registerPlugin<ApkUpdater>('ApkUpdater')
  let found: { url: string; sha256: string } | undefined
  return {
    async check() {
      const res = await fetch(`${releases}/latest`, { cache: 'no-store' })
      if (!res.ok) throw new Error(`GitHub answered ${res.status}`)
      const release = (await res.json()) as Release
      if (!isNewer(release.tag_name, version)) return null
      const apk = release.assets.find((a) => a.name.endsWith('.apk'))
      if (!apk?.digest?.startsWith('sha256:')) throw new Error('This release has no Android app')
      found = { url: apk.browser_download_url, sha256: apk.digest.slice('sha256:'.length) }
      return release.tag_name
    },
    async download(tell) {
      if (!found) throw new Error('Check for an update first')
      const listener = await plugin.addListener('progress', (e) => tell(e.percent))
      await plugin.download(found).finally(() => listener.remove())
    },
    install: () => plugin.install(),
  }
}

const bridge = (globalThis as { pixboardDesktop?: DesktopBridge }).pixboardDesktop

/** Missing on the website, which is always the latest version. */
export const updater: Updater | undefined = bridge ? desktopUpdater(bridge) : Capacitor.getPlatform() === 'android' ? androidUpdater() : undefined
