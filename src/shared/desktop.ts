/** What the desktop window offers the screens. See src/desktop/preload.ts. */
export interface DesktopBridge {
  /** The newer version, or null when this is the latest. */
  check(): Promise<string | null>
  download(): Promise<void>
  install(): Promise<void>
  onProgress(tell: (percent: number) => void): void
}
