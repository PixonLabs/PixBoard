// The Linux and Windows app: one window around the same screens as the website.
import { readFile, rm, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { app, BrowserWindow, ipcMain, net, protocol, safeStorage, session, shell } from 'electron'
import { autoUpdater } from 'electron-updater'
import { CSP } from '../shared/csp'
import { desktopAi } from './ai'
import { desktopGoogle } from './google'
import { installDeb, startAgain } from './install-deb'
import { desktopSource } from './source'

// Put in by vite.desktop.config.ts. Empty in a build without a Google client.
declare const __GOOGLE_CLIENT_ID__: string
declare const __GOOGLE_CLIENT_SECRET__: string

const ORIGIN = 'app://pixboard'
const SCREENS = join(__dirname, '../device')
const APP_CSP = [...CSP, "frame-ancestors 'none'"].join('; ')

// The empty page a custom screen runs in. It gets no network at all, and is locked even when opened on its own.
const FRAME_CSP = "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; form-action 'none'; base-uri 'none'; frame-ancestors 'self'; sandbox allow-scripts"
// The page an app's React screens run in: only our kit starts, and no network. public/page.html says the same.
// Forms are allowed so a page hears its own submits. form-action keeps them from being sent anywhere.
const PAGE_CSP = "default-src 'none'; script-src app://pixboard/mini-kit.js 'sha256-UCnKiPhGJjEavuWQA2+XOEhJSaNyK2Chr+0pZsqWgHk=' 'unsafe-eval'; style-src 'unsafe-inline'; img-src data:; form-action 'none'; base-uri 'none'; frame-ancestors 'self'; sandbox allow-scripts allow-forms"
// The thread an app's functions run in: only its own script starts, and no network. public/functions.html says the same.
const FN_CSP = "default-src 'none'; script-src 'sha256-O2a3vSnFBIUPe80msLwh8OY2KJ2BQe/DYvzEpqKB164=' 'unsafe-eval'; worker-src blob:; form-action 'none'; base-uri 'none'; frame-ancestors 'self'; sandbox allow-scripts"

let win: BrowserWindow | undefined

// No title bar of its own, only the window's buttons on top of the screens. Keep the height in step with --bar in theme.css.
const windowButtons = (dark: boolean) => ({ color: '#00000000', symbolColor: dark ? '#eef1ff' : '#0b1030', height: 40 })

// A real address, unlike file://, gives the boards a safe and lasting place to live.
protocol.registerSchemesAsPrivileged([{ scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true, codeCache: true } }])

function serveScreens() {
  protocol.handle('app', async (request) => {
    const url = new URL(request.url)
    if (url.host !== 'pixboard') return new Response(null, { status: 404 })
    // Addresses such as /b/123 are screens, not files. URL has already resolved any "..".
    const path = /\.\w+$/.test(url.pathname) ? decodeURIComponent(url.pathname) : '/index.html'
    const file = join(SCREENS, path)
    if (!file.startsWith(SCREENS)) return new Response(null, { status: 404 })
    const res = await net.fetch(pathToFileURL(file).href).catch(() => new Response(null, { status: 404 }))
    const headers = new Headers(res.headers)
    headers.set('content-security-policy', path === '/mini.html' ? FRAME_CSP : path === '/page.html' ? PAGE_CSP : path === '/functions.html' ? FN_CSP : APP_CSP)
    return new Response(res.body, { status: res.status, headers })
  })
}

function openWindow() {
  win = new BrowserWindow({
    width: 1280,
    height: 800,
    minWidth: 360,
    minHeight: 480,
    backgroundColor: '#060713',
    autoHideMenuBar: true,
    titleBarStyle: 'hidden',
    titleBarOverlay: windowButtons(true),
    icon: process.platform === 'linux' ? join(__dirname, '../device/icon.png') : undefined,
    webPreferences: { preload: join(__dirname, 'preload.cjs') },
  })
  // Network rules do not cover WebRTC, which a custom screen could use to send data out.
  win.webContents.setWebRTCIPHandlingPolicy('disable_non_proxied_udp')
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://')) void shell.openExternal(url)
    return { action: 'deny' }
  })
  win.webContents.on('will-navigate', (e) => {
    if (!e.url.startsWith(`${ORIGIN}/`)) e.preventDefault()
  })
  // The screens hold the window open while an edit is being saved. That takes a moment, so close it right after.
  win.webContents.on('will-prevent-unload', () => setTimeout(() => win?.close(), 100))
  win.on('closed', () => (win = undefined))
  void win.loadURL(`${ORIGIN}/`)
}

function offerUpdates() {
  autoUpdater.autoDownload = false
  autoUpdater.autoInstallOnAppQuit = false
  autoUpdater.on('download-progress', (p) => win?.webContents.send('update:progress', p.percent))
  ipcMain.handle('update:check', async () => {
    const found = await autoUpdater.checkForUpdates()
    if (!found) throw new Error('Updates work only in the installed app')
    return found.isUpdateAvailable ? found.updateInfo.version : null
  })
  let downloaded: string | undefined
  ipcMain.handle('update:download', async () => void ([downloaded] = await autoUpdater.downloadUpdate()))
  ipcMain.handle('update:install', async () => {
    if (process.platform !== 'linux') return autoUpdater.quitAndInstall(true, true)
    if (!downloaded) throw new Error('Download the update first')
    await installDeb(downloaded)
    startAgain(process.execPath)
    app.quit()
  })
}

/** The lasting key on disk, encrypted by the system. Where the system can't encrypt, it lasts only until the app closes. */
function keyStore() {
  const file = join(app.getPath('userData'), 'google-key')
  let kept: string | null = null
  return {
    async read() {
      if (!(await safeStorage.isAsyncEncryptionAvailable())) return kept
      try {
        return (await safeStorage.decryptStringAsync(await readFile(file))).result
      } catch {
        return null
      }
    },
    async write(key: string) {
      kept = key
      if (await safeStorage.isAsyncEncryptionAvailable()) await writeFile(file, await safeStorage.encryptStringAsync(key), { mode: 0o600 })
    },
    async clear() {
      kept = null
      await rm(file, { force: true })
    },
  }
}

function offerAi() {
  const file = join(app.getPath('userData'), 'ai-models')
  let kept: string | null = null
  const ai = desktopAi({
    fetch: (input, init) => net.fetch(input as string, init),
    store: {
      async read() {
        if (!(await safeStorage.isAsyncEncryptionAvailable())) return kept
        try {
          return (await safeStorage.decryptStringAsync(await readFile(file))).result
        } catch {
          return kept
        }
      },
      async write(text) {
        kept = text
        if (await safeStorage.isAsyncEncryptionAvailable()) await writeFile(file, await safeStorage.encryptStringAsync(text), { mode: 0o600 })
      },
    },
  })
  ipcMain.handle('ai:list', () => ai.list())
  ipcMain.handle('ai:save', (_, model, key?: string) => ai.save(model, key))
  ipcMain.handle('ai:remove', (_, id: string) => ai.remove(id))
  ipcMain.handle('ai:order', (_, ids: string[]) => ai.order(ids))
  ipcMain.handle('ai:export', () => ai.export())
  ipcMain.handle('ai:replace', (_, models) => ai.replace(models))
  ipcMain.handle('ai:post', (_, id: string, path: string, body: string) => ai.post(id, path, body))
}

function offerGoogle() {
  if (!__GOOGLE_CLIENT_ID__) return
  const google = desktopGoogle({
    clientId: __GOOGLE_CLIENT_ID__,
    clientSecret: __GOOGLE_CLIENT_SECRET__,
    openBrowser: (url) => shell.openExternal(url),
    fetch: (input, init) => net.fetch(input as string, init),
    store: keyStore(),
  })
  ipcMain.handle('google:signIn', async () => {
    const token = await google.signIn()
    win?.focus()
    return token
  })
  ipcMain.handle('google:token', (_, email: string, refused?: string) => google.token(email, refused))
  ipcMain.handle('google:signOut', (_, email: string) => google.signOut(email))
  ipcMain.handle('google:pickFile', async (_, types: string) => {
    const text = await google.pickFile(types)
    win?.focus()
    return text
  })
  ipcMain.handle('google:saveFile', async (_, name: string, text: string, type: string) => {
    await google.saveFile(name, text, type)
    win?.focus()
  })
}

function offerSources() {
  const read = desktopSource()
  ipcMain.handle('source:read', (_, url: string) => read(url))
}

// Two copies would fight over the same boards.
if (!app.requestSingleInstanceLock()) app.quit()
else {
  app.on('second-instance', () => {
    if (win?.isMinimized()) win.restore()
    win?.focus()
  })
  app.on('window-all-closed', () => app.quit())
  void app.whenReady().then(() => {
    session.defaultSession.setPermissionRequestHandler((_, permission, answer) => answer(permission === 'persistent-storage' || permission === 'clipboard-sanitized-write'))
    serveScreens()
    // Only frames with a process of their own: never the window itself.
    ipcMain.handle('frames:stop', () => {
      const main = win?.webContents.mainFrame
      for (const frame of main?.frames ?? []) if (frame.osProcessId > 0 && frame.osProcessId !== main!.osProcessId) process.kill(frame.osProcessId)
    })
    ipcMain.on('window:buttons', (_, dark: boolean) => win?.setTitleBarOverlay(windowButtons(dark)))
    // Windows needs this to tie the window to its Start menu shortcut and icon.
    app.setAppUserModelId('com.pixonlabs.pixboard')
    if (process.platform === 'linux' && app.isPackaged) {
      const data = process.env.XDG_DATA_HOME || join(app.getPath('home'), '.local/share')
      // The 0.7.1 AppImage added its own menu entry, which would hide the installed app's.
      void rm(join(data, 'applications/pixboard.desktop'), { force: true }).catch(console.error)
    }
    offerUpdates()
    offerGoogle()
    offerAi()
    offerSources()
    openWindow()
  })
}
