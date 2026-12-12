import { app, BrowserWindow, net, protocol, session, shell } from 'electron'
import { join, normalize, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { autoUpdater } from 'electron-updater'
import { registerIpcHandlers } from './ipc'

const RENDERER_SCHEME = (process.env.VITE_APP_PROTOCOL || 'nbafile').replace(/[^a-z0-9-]/gi, '')
const RENDERER_HOST = 'app'
const OAUTH_CALLBACK_PREFIX = `${RENDERER_SCHEME}://auth-callback`

let mainWindow: BrowserWindow | null = null
let pendingOAuthCallbackUrl: string | null = null

protocol.registerSchemesAsPrivileged([
  {
    scheme: RENDERER_SCHEME,
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      corsEnabled: true,
      stream: true
    }
  }
])

function findOAuthCallbackInArgv(argv: string[]): string | null {
  return argv.find((arg) => arg.toLowerCase().startsWith(OAUTH_CALLBACK_PREFIX.toLowerCase())) ?? null
}

function deliverOAuthCallback(url: string): void {
  if (mainWindow && !mainWindow.isDestroyed()) {
    if (mainWindow.isMinimized()) mainWindow.restore()
    mainWindow.focus()
    mainWindow.webContents.send('nba:oauth-callback', url)
    pendingOAuthCallbackUrl = null
  } else {
    pendingOAuthCallbackUrl = url
  }
}

function registerCustomProtocolClient(): void {
  if (process.defaultApp) {
    if (process.argv.length >= 2) {
      app.setAsDefaultProtocolClient(RENDERER_SCHEME, process.execPath, [resolve(process.argv[1])])
    }
  } else {
    app.setAsDefaultProtocolClient(RENDERER_SCHEME)
  }
}

function buildContentSecurityPolicy(isDev: boolean): string {
  const supabaseUrl = (process.env.VITE_SUPABASE_URL || '').trim()
  let supabaseOrigin = ''
  let supabaseWsOrigin = ''
  if (supabaseUrl.startsWith('http')) {
    try {
      const parsed = new URL(supabaseUrl)
      supabaseOrigin = parsed.origin
      supabaseWsOrigin = parsed.origin.replace(/^http/, 'ws')
    } catch {
      // Ignore invalid URL during initial unconfigured boot
    }
  }

  const devScript = isDev
    ? "'unsafe-inline' 'unsafe-eval' 'wasm-unsafe-eval' http://localhost:*"
    : "'wasm-unsafe-eval'"
  const devConnect = isDev ? 'http://localhost:* ws://localhost:*' : ''

  const directives = [
    `default-src 'self' ${RENDERER_SCHEME}:`,
    `script-src 'self' ${RENDERER_SCHEME}: ${devScript} https://cdn.jsdelivr.net`,
    `style-src 'self' ${RENDERER_SCHEME}: 'unsafe-inline'`,
    `img-src 'self' ${RENDERER_SCHEME}: data: blob: https://*.googleusercontent.com`,
    `font-src 'self' ${RENDERER_SCHEME}: data:`,
    `connect-src 'self' ${RENDERER_SCHEME}: ${devConnect} ${supabaseOrigin} ${supabaseWsOrigin} https://cdn.jsdelivr.net`,
    `worker-src 'self' ${RENDERER_SCHEME}: blob: https://cdn.jsdelivr.net`,
    `frame-src 'none'`,
    `object-src 'none'`,
    `base-uri 'self'`
  ]

  return directives.join('; ')
}

function setupCspAndNavigationGuards(win: BrowserWindow, isDev: boolean): void {
  const csp = buildContentSecurityPolicy(isDev)
  session.defaultSession.webRequest.onHeadersReceived((details, callback) => {
    const headers = { ...(details.responseHeaders || {}) }
    headers['Content-Security-Policy'] = [csp]
    callback({ responseHeaders: headers })
  })

  win.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://') || url.startsWith('http://')) {
      void shell.openExternal(url)
    }
    return { action: 'deny' }
  })

  win.webContents.on('will-navigate', (event, targetUrl) => {
    const allowedPrefix = isDev
      ? process.env['ELECTRON_RENDERER_URL'] || 'http://localhost:'
      : `${RENDERER_SCHEME}://${RENDERER_HOST}/`
    if (!targetUrl.startsWith(allowedPrefix)) {
      event.preventDefault()
    }
  })
}

function registerRendererProtocol(): void {
  const rendererRoot = resolve(join(__dirname, '../renderer'))

  protocol.handle(RENDERER_SCHEME, (request) => {
    const url = new URL(request.url)
    let relPath = decodeURIComponent(url.pathname)
    if (relPath === '/' || relPath === '') {
      relPath = '/index.html'
    }
    const candidate = normalize(join(rendererRoot, relPath))
    const safeTarget = candidate.startsWith(rendererRoot)
      ? candidate
      : join(rendererRoot, 'index.html')

    return net.fetch(pathToFileURL(safeTarget).toString()).catch(() => {
      return net.fetch(pathToFileURL(join(rendererRoot, 'index.html')).toString())
    })
  })
}

function setupOptionalAutoUpdater(): void {
  if (!app.isPackaged) return
  try {
    autoUpdater.logger = null
    autoUpdater.autoDownload = false
    autoUpdater.on('error', () => {
      // Optional update feed may not be configured; suppress noisy errors
    })
    autoUpdater.checkForUpdatesAndNotify().catch(() => {
      // Optional update feed may not be configured; ignore gracefully
    })
  } catch {
    // Ignore when app-update.yml is absent
  }
}

function createMainWindow(): BrowserWindow {
  const isDev = !app.isPackaged && Boolean(process.env['ELECTRON_RENDERER_URL'])
  const isSmokeTest = process.argv.includes('--smoke-test')

  const win = new BrowserWindow({
    width: 1380,
    height: 860,
    minWidth: 900,
    minHeight: 640,
    show: !isSmokeTest,
    title: 'ACCREDIFY — NBA Course File Generator',
    autoHideMenuBar: true,
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true
    }
  })

  setupCspAndNavigationGuards(win, isDev)

  if (!isSmokeTest) {
    win.once('ready-to-show', () => {
      win.show()
    })
  } else {
    const errors: string[] = []
    win.webContents.on('console-message', (_e, level, message) => {
      if (level >= 3) errors.push(message)
    })
    win.webContents.once('did-fail-load', (_e, code, desc) => {
      console.error(`SMOKE_TEST_LOAD_FAILED: ${code} ${desc}`)
      app.exit(1)
    })
    win.webContents.once('did-finish-load', async () => {
      try {
        await new Promise((r) => setTimeout(r, 800))
        const summary = await win.webContents.executeJavaScript(
          `JSON.stringify({ title: document.title, textLen: document.body.innerText.trim().length, hasBridge: Boolean(window.electronApi), hasAuthStorage: Boolean(window.electronApi?.authStorage), preview: document.body.innerText.trim().slice(0, 120) })`
        )
        console.log('SMOKE_TEST_OK:', summary)
        if (errors.length > 0) {
          console.error('SMOKE_TEST_CONSOLE_ERRORS:', JSON.stringify(errors))
          app.exit(1)
          return
        }
        app.exit(0)
      } catch (err) {
        console.error('SMOKE_TEST_ERROR:', err)
        app.exit(1)
      }
    })
  }

  if (isDev && process.env['ELECTRON_RENDERER_URL']) {
    void win.loadURL(process.env['ELECTRON_RENDERER_URL'])
  } else {
    void win.loadURL(`${RENDERER_SCHEME}://${RENDERER_HOST}/`)
  }

  mainWindow = win
  return win
}

const gotSingleInstanceLock = app.requestSingleInstanceLock()

if (!gotSingleInstanceLock) {
  app.quit()
} else {
  const coldStartCallback = findOAuthCallbackInArgv(process.argv)
  if (coldStartCallback) {
    pendingOAuthCallbackUrl = coldStartCallback
  }

  app.on('second-instance', (_event, argv) => {
    const callbackUrl = findOAuthCallbackInArgv(argv)
    if (callbackUrl) {
      deliverOAuthCallback(callbackUrl)
    } else if (mainWindow && !mainWindow.isDestroyed()) {
      if (mainWindow.isMinimized()) mainWindow.restore()
      mainWindow.focus()
    }
  })

  app.on('open-url', (event, url) => {
    if (url.toLowerCase().startsWith(OAUTH_CALLBACK_PREFIX.toLowerCase())) {
      event.preventDefault()
      deliverOAuthCallback(url)
    }
  })

  app.whenReady().then(() => {
    app.setAppUserModelId('com.nba.coursefilegenerator')
    registerCustomProtocolClient()
    registerRendererProtocol()
    registerIpcHandlers(() => {
      const next = pendingOAuthCallbackUrl
      pendingOAuthCallbackUrl = null
      return next
    })
    createMainWindow()
    setupOptionalAutoUpdater()

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) {
        createMainWindow()
      }
    })
  })

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') {
      app.quit()
    }
  })
}
