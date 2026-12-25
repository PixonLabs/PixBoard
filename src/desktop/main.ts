// The Linux and Windows app: one window around the same screens as the website.
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { app, BrowserWindow, ipcMain, net, protocol, session, shell } from 'electron'
import { autoUpdater } from 'electron-updater'

const ORIGIN = 'app://pixboard'
const SCREENS = join(__dirname, '../device')
const CSP = [
  "default-src 'self'",
  "script-src 'self' 'wasm-unsafe-eval'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  // GitHub tells what a newer version changes.
  "connect-src 'self' data: https://api.github.com",
  "object-src 'none'",
  "base-uri 'none'",
  "frame-ancestors 'none'",
].join('; ')

let win: BrowserWindow | undefined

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
    headers.set('content-security-policy', CSP)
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
    icon: process.platform === 'linux' ? join(__dirname, '../device/icon.png') : undefined,
    webPreferences: { preload: join(__dirname, 'preload.cjs') },
  })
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
  ipcMain.handle('update:download', async () => void (await autoUpdater.downloadUpdate()))
  ipcMain.handle('update:install', () => autoUpdater.quitAndInstall(true, true))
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
    session.defaultSession.setPermissionRequestHandler((_, permission, answer) => answer(permission === 'persistent-storage'))
    serveScreens()
    offerUpdates()
    openWindow()
  })
}
