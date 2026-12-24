import { App } from '@capacitor/app'
import { Capacitor, SystemBars, SystemBarsStyle } from '@capacitor/core'

/** Fits the screens to Android. Does nothing elsewhere. */
export function fitAndroid() {
  if (Capacitor.getPlatform() !== 'android') return
  followBackButton()
  colorStatusBar()
}

/** Closes an open sheet first, then goes back a screen, then leaves the app. */
function followBackButton() {
  void App.addListener('backButton', ({ canGoBack }) => {
    const open = document.querySelector('dialog[open], [role=dialog]')
    if (open instanceof HTMLDialogElement) open.dispatchEvent(new Event('cancel', { cancelable: true }))
    else if (open) open.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    else if (canGoBack) history.back()
    else void App.minimizeApp()
  })
}

/** The clock and icons at the top turn white on dark screens, and on boards, whose header is always dark. */
function colorStatusBar() {
  const root = document.documentElement
  const match = () => {
    const dark = root.dataset.theme === 'dark' || location.pathname.startsWith('/b/')
    void SystemBars.setStyle({ style: dark ? SystemBarsStyle.Dark : SystemBarsStyle.Light })
  }
  match()
  new MutationObserver(match).observe(root, { attributeFilter: ['data-theme'] })
  for (const moved of ['popstate', 'pushState', 'replaceState']) addEventListener(moved, match)
}
