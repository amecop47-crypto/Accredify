import { app, BrowserWindow, dialog, ipcMain, safeStorage, shell } from 'electron'
import { writeFile } from 'node:fs/promises'
import Store from 'electron-store'

const authStore = new Store<Record<string, string>>({
  name: 'nba-course-file-supabase-auth'
})

function readEncryptedItem(key: string): string | null {
  const raw = authStore.get(key)
  if (typeof raw !== 'string') return null

  if (raw.startsWith('enc:')) {
    if (!safeStorage.isEncryptionAvailable()) return null
    try {
      const buf = Buffer.from(raw.slice(4), 'base64')
      return safeStorage.decryptString(buf)
    } catch {
      return null
    }
  }

  if (raw.startsWith('plain:')) {
    return raw.slice(6)
  }

  return raw
}

function writeEncryptedItem(key: string, value: string): void {
  if (safeStorage.isEncryptionAvailable()) {
    const encrypted = safeStorage.encryptString(value).toString('base64')
    authStore.set(key, `enc:${encrypted}`)
    return
  }
  authStore.set(key, `plain:${value}`)
}

export function registerIpcHandlers(consumePendingOAuthUrl: () => string | null): void {
  ipcMain.handle(
    'nba:save-docx-dialog',
    async (event, defaultFileName: string, data: Uint8Array) => {
      const win = BrowserWindow.fromWebContents(event.sender)
      const safeName = defaultFileName.replace(/[<>:"/\\|?*]+/g, '_')
      const finalName = safeName.toLowerCase().endsWith('.docx') ? safeName : `${safeName}.docx`

      const dialogOptions = {
        title: 'Save NBA Course File Document',
        defaultPath: finalName,
        filters: [{ name: 'Word Document (*.docx)', extensions: ['docx'] }]
      }
      const result = win
        ? await dialog.showSaveDialog(win, dialogOptions)
        : await dialog.showSaveDialog(dialogOptions)

      if (result.canceled || !result.filePath) {
        return { saved: false }
      }

      await writeFile(result.filePath, Buffer.from(data))
      return { saved: true, filePath: result.filePath }
    }
  )

  ipcMain.handle('nba:open-external-url', async (_event, url: string) => {
    const parsed = new URL(url)
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      throw new Error(`Refusing to open non-HTTP(S) URL: ${parsed.protocol}`)
    }
    await shell.openExternal(url)
  })

  ipcMain.handle('nba:get-app-info', () => ({
    version: app.getVersion(),
    platform: process.platform,
    isPackaged: app.isPackaged
  }))

  ipcMain.handle('nba:auth-storage:get', (_event, key: string) => readEncryptedItem(key))
  ipcMain.handle('nba:auth-storage:set', (_event, key: string, value: string) => {
    writeEncryptedItem(key, value)
  })
  ipcMain.handle('nba:auth-storage:remove', (_event, key: string) => {
    authStore.delete(key)
  })

  ipcMain.handle('nba:consume-oauth-callback', () => consumePendingOAuthUrl())
}
