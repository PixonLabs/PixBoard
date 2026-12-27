import { Capacitor, registerPlugin } from '@capacitor/core'
import type { DesktopBridge } from '../../shared/desktop'
import { sourceUrl } from '../../shared/source'

/** The Java half is android/app/src/main/java/com/pixonlabs/pixboard/WebSource.java */
interface WebSource {
  read(options: { url: string }): Promise<{ text: string }>
}

function androidSource() {
  const plugin = registerPlugin<WebSource>('WebSource')
  return async (url: string) => (await plugin.read({ url })).text
}

const native = Capacitor.getPlatform() === 'android' ? androidSource() : (globalThis as { pixboardDesktop?: DesktopBridge }).pixboardDesktop?.readSource

/** Null on the website, where the browser can't check what it connects to. */
export const readSource: ((url: string) => Promise<string>) | null = native
  ? async (url) => {
      try {
        // The native side gets the address as URL writes it, and checks it again.
        return await native(sourceUrl(url) ?? url)
      } catch (error) {
        // The desktop puts its own words in front of ours.
        throw new Error((error as Error).message.replace(/^Error invoking remote method '[^']*': (\w*Error: )?/, ''))
      }
    }
  : null
