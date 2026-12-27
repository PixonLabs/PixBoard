import { Capacitor, registerPlugin } from '@capacitor/core'
import type { DesktopBridge, Google } from '../../shared/desktop'

export type { Google }

/** The Java half is android/app/src/main/java/com/pixonlabs/pixboard/GoogleAccount.java */
interface GoogleAccount {
  signIn(): Promise<{ token: string }>
  token(options: { email: string; refused?: string }): Promise<{ token: string | null }>
}

function androidGoogle(): Google {
  const plugin = registerPlugin<GoogleAccount>('GoogleAccount')
  return {
    signIn: async () => (await plugin.signIn()).token,
    token: async (email, refused) => (await plugin.token({ email, refused })).token,
    // Android keeps the account, and signIn always asks which one to use.
    signOut: async () => {},
  }
}

const bridge = (globalThis as { pixboardDesktop?: DesktopBridge }).pixboardDesktop

/** Only Linux and Windows: Android's own file picker shows Drive. */
export const pickDriveFile = bridge?.pickDriveFile
/** Linux and Windows too: Android's own "save as" screen offers Drive. */
export const saveDriveFile = bridge?.saveDriveFile

/** Undefined on the website, and in a desktop app built without a client id. */
export const google: Google | undefined = Capacitor.getPlatform() === 'android' ? androidGoogle() : bridge?.google
