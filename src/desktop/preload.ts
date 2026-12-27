import { contextBridge, ipcRenderer } from 'electron'
import type { AiNative } from '../shared/ai'
import type { DesktopBridge, Google } from '../shared/desktop'

// Put in by vite.desktop.config.ts.
declare const __GOOGLE_CLIENT_ID__: string

const google: Google = {
  signIn: () => ipcRenderer.invoke('google:signIn'),
  token: (email, refused) => ipcRenderer.invoke('google:token', email, refused),
  signOut: (email) => ipcRenderer.invoke('google:signOut', email),
}

const ai: AiNative = {
  list: () => ipcRenderer.invoke('ai:list'),
  save: (model, key) => ipcRenderer.invoke('ai:save', model, key),
  remove: (id) => ipcRenderer.invoke('ai:remove', id),
  order: (ids) => ipcRenderer.invoke('ai:order', ids),
  export: () => ipcRenderer.invoke('ai:export'),
  replace: (models) => ipcRenderer.invoke('ai:replace', models),
  post: (id, path, body) => ipcRenderer.invoke('ai:post', id, path, body),
}

contextBridge.exposeInMainWorld('pixboardDesktop', {
  check: () => ipcRenderer.invoke('update:check'),
  download: () => ipcRenderer.invoke('update:download'),
  install: () => ipcRenderer.invoke('update:install'),
  onProgress: (tell) => void ipcRenderer.on('update:progress', (_, percent: number) => tell(percent)),
  windowButtons: (dark) => ipcRenderer.send('window:buttons', dark),
  stopFrames: () => ipcRenderer.invoke('frames:stop'),
  google: __GOOGLE_CLIENT_ID__ ? google : undefined,
  pickDriveFile: __GOOGLE_CLIENT_ID__ ? (types) => ipcRenderer.invoke('google:pickFile', types) : undefined,
  saveDriveFile: __GOOGLE_CLIENT_ID__ ? (name, text, type) => ipcRenderer.invoke('google:saveFile', name, text, type) : undefined,
  ai,
  readSource: (url) => ipcRenderer.invoke('source:read', url),
} satisfies DesktopBridge)
