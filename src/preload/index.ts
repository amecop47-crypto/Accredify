import { contextBridge, ipcRenderer } from 'electron'
import type { ElectronBridgeApi } from '@shared/types'

const api: ElectronBridgeApi = {
  saveDocxDialog: (defaultFileName, data) =>
    ipcRenderer.invoke('nba:save-docx-dialog', defaultFileName, data),
  openExternalUrl: (url) => ipcRenderer.invoke('nba:open-external-url', url),
  getAppInfo: () => ipcRenderer.invoke('nba:get-app-info'),
  authStorage: {
    getItem: (key) => ipcRenderer.invoke('nba:auth-storage:get', key),
    setItem: (key, value) => ipcRenderer.invoke('nba:auth-storage:set', key, value),
    removeItem: (key) => ipcRenderer.invoke('nba:auth-storage:remove', key)
  },
  onOAuthCallback: (listener) => {
    const handler = (_event: Electron.IpcRendererEvent, url: string) => {
      listener(url)
    }
    ipcRenderer.on('nba:oauth-callback', handler)
    return () => {
      ipcRenderer.removeListener('nba:oauth-callback', handler)
    }
  },
  consumePendingOAuthCallback: () => ipcRenderer.invoke('nba:consume-oauth-callback')
}

contextBridge.exposeInMainWorld('electronApi', api)
