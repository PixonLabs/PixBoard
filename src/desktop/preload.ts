import { contextBridge, ipcRenderer } from 'electron'
import type { DesktopBridge } from '../shared/desktop'

contextBridge.exposeInMainWorld('pixboardDesktop', {
  check: () => ipcRenderer.invoke('update:check'),
  download: () => ipcRenderer.invoke('update:download'),
  install: () => ipcRenderer.invoke('update:install'),
  onProgress: (tell) => void ipcRenderer.on('update:progress', (_, percent: number) => tell(percent)),
} satisfies DesktopBridge)
