import type { DesktopBridge } from '../../shared/desktop'

/** Fits the screens to the Linux and Windows window. Does nothing elsewhere. */
export function fitDesktop() {
  const bridge = (globalThis as { pixboardDesktop?: DesktopBridge }).pixboardDesktop
  if (!bridge) return
  // The window's buttons sit on our own background, so their color follows the theme.
  const root = document.documentElement
  const match = () => bridge.windowButtons(root.dataset.theme === 'dark')
  match()
  new MutationObserver(match).observe(root, { attributeFilter: ['data-theme'] })
}
