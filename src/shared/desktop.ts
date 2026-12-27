import type { AiNative } from './ai'

/** What the desktop window offers the screens. See src/desktop/preload.ts. */
export interface DesktopBridge {
  /** The newer version, or null when this is the latest. */
  check(): Promise<string | null>
  download(): Promise<void>
  install(): Promise<void>
  onProgress(tell: (percent: number) => void): void
  /** Missing when the app was built without a Google client id. */
  /** Colors the window's buttons for a dark or light screen. */
  windowButtons(dark: boolean): void
  /** Ends the processes of frames inside the window: a custom screen stuck in a loop would spin forever. */
  stopFrames?(): Promise<void>
  google?: Google
  /** The text of a file the person picks in Google Drive, or null when they pick none. Missing like `google`. */
  pickDriveFile?(types: string): Promise<string | null>
  /** Makes a new file in the person's Google Drive. Missing like `google`. */
  saveDriveFile?(name: string, text: string, type: string): Promise<void>
  ai?: AiNative
  /** The text at an internet address an app names. See src/desktop/source.ts. */
  readSource?(url: string): Promise<string>
}

/** Google sign-in on this device. */
export interface Google {
  /** Asks the person. Gives an access token. Rejects when they cancel. */
  signIn(): Promise<string>
  /** A working access token without asking, or null when they must sign in again. A token that Google refused is thrown away first. */
  token(email: string, refused?: string): Promise<string | null>
  /** Forgets the account on this device. */
  signOut(email: string): Promise<void>
}
