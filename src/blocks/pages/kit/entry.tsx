// The one script of an app's page. It takes the page's code from the app around the frame, once, and runs it.
import './lock'
import * as React from 'react'
import { flushSync } from 'react-dom'
import { createRoot } from 'react-dom/client'
import * as runtime from 'react/jsx-runtime'
import { MenuProvider } from '../../../web/ui/menu'
import { searchLongSelects } from '../../../web/ui/search-select'
import { setRates } from '../../../shared/rates'
import { data, report, saved, say, useBoard, useSaved, useView } from './board'
import { makeTick } from './guard'
import * as pieces from './pieces'

const reason = (error: unknown) => (error instanceof Error ? error.message : String(error))
// The browser hides the words of what the kit itself throws, so those report before they throw.
window.addEventListener('error', (e) => e.error && report(reason(e.error)))
window.addEventListener('unhandledrejection', (e) => report(reason(e.reason)))

// Nothing takes a form here: sending one would only replace the page with a browser error. After the page's own handler, which React's form actions need.
window.addEventListener('submit', (e) => e.preventDefault())

searchLongSelects()

class Catch extends React.Component<{ children: React.ReactNode }, { error?: unknown }> {
  state: { error?: unknown } = {}
  static getDerivedStateFromError = (error: unknown) => ({ error })
  componentDidCatch(error: unknown) {
    report(reason(error))
  }
  render() {
    return this.state.error ? <p className="glass p-4">This page stopped: {reason(this.state.error)}</p> : this.props.children
  }
}

const modules: Record<string, unknown> = { react: React, 'react/jsx-runtime': runtime, pixboard: { useBoard, useSaved, useView, ...pieces } }
function need(name: string) {
  if (!Object.hasOwn(modules, name)) throw new Error(`There is no "${name}". Import only from "react" and "pixboard".`)
  return modules[name]
}

function run(js: string, css: string) {
  // Old WebViews put the native bridge in every frame, this one too.
  if ('androidBridge' in window) return report('Update Android System WebView to open this app.')
  const sheet = new CSSStyleSheet()
  sheet.replaceSync(css)
  document.adoptedStyleSheets = [sheet]
  try {
    const exports: { default?: React.ComponentType } = {}
    // Made by the page's inline script: see page.html.
    ;(window as unknown as { pageCode(js: string): (...args: unknown[]) => void }).pageCode(js)(need, exports, makeTick(report))
    const Page = exports.default
    if (!Page) throw new Error('The page has no default export')
    const root = document.getElementById('root')!
    flushSync(() =>
      createRoot(root, { onCaughtError: () => {} }).render(
        <MenuProvider>
          <Catch>
            <Page />
          </Catch>
        </MenuProvider>,
      ),
    )
    // Not a frame callback: a hidden frame gets none.
    setTimeout(() => {
      if (!root.hasChildNodes() && !document.querySelector('dialog, aside')) report('The page shows nothing')
    })
  } catch (error) {
    report(reason(error))
  }
}

function theme({ theme, look, clear, dir }: Record<string, string>) {
  const root = document.documentElement
  Object.assign(root.dataset, { theme, look })
  root.style.setProperty('--clear', clear!)
  root.style.colorScheme = theme === 'dark' ? 'dark' : 'light'
  root.dir = dir!
}

let started = false
addEventListener('message', (e) => {
  if (e.source !== parent) return
  const m = e.data
  if (m.type === 'ping') say({ do: 'pong' })
  else if (m.type === 'data') (setRates(m.rates), data.set(m.data))
  else if (m.type === 'saved') saved.set(m.saved)
  else if (m.type === 'theme') theme(m)
  else if (m.type === 'fonts') {
    for (const f of m.fonts) {
      const face = new FontFace(f.family, f.data, f.descriptors)
      document.fonts.add(face)
      void face.load().catch(() => {})
    }
  } else if (m.type === 'code' && !started) {
    started = true
    run(m.js, m.css)
    setTimeout(() => say({ do: 'ready' }))
  }
})
if (parent !== window) say('code?')
