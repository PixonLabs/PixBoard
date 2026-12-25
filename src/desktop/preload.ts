import { contextBridge, ipcRenderer } from 'electron'
import type { DesktopBridge, Google } from '../shared/desktop'

// Put in by vite.desktop.config.ts.
declare const __GOOGLE_CLIENT_ID__: string

const google: Google = {
  signIn: () => ipcRenderer.invoke('google:signIn'),
  token: (email, refused) => ipcRenderer.invoke('google:token', email, refused),
  signOut: (email) => ipcRenderer.invoke('google:signOut', email),
}

contextBridge.exposeInMainWorld('pixboardDesktop', {
  check: () => ipcRenderer.invoke('update:check'),
  download: () => ipcRenderer.invoke('update:download'),
  install: () => ipcRenderer.invoke('update:install'),
  onProgress: (tell) => void ipcRenderer.on('update:progress', (_, percent: number) => tell(percent)),
  google: __GOOGLE_CLIENT_ID__ ? google : undefined,
} satisfies DesktopBridge)
