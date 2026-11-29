// Peppercase Filament for Windows: a window onto the published web app (so it updates itself),
// with Google sign-in done in the system browser because Google blocks sign-in inside embedded apps.
const { app, BrowserWindow, ipcMain, shell, Menu } = require('electron')
const http = require('node:http')
const crypto = require('node:crypto')
const fs = require('node:fs')
const path = require('node:path')

const SITE = process.env.PEPPERCASE_URL || 'https://rompn8.github.io/Filament-Stock-Tracker/'
const siteOrigin = new URL(SITE).origin
const sitePath = new URL(SITE).pathname

if (!app.requestSingleInstanceLock()) app.quit()

let win = null
const stateFile = () => path.join(app.getPath('userData'), 'window.json')
function loadBounds() {
  try {
    return JSON.parse(fs.readFileSync(stateFile(), 'utf8'))
  } catch {
    return { width: 1200, height: 860 }
  }
}

function isAppUrl(url) {
  try {
    const u = new URL(url)
    return u.origin === siteOrigin && u.pathname.startsWith(sitePath)
  } catch {
    return false
  }
}

function createWindow() {
  const bounds = loadBounds()
  win = new BrowserWindow({
    ...bounds,
    minWidth: 380,
    minHeight: 560,
    title: 'Peppercase Filament',
    backgroundColor: '#151413',
    icon: path.join(__dirname, 'build', 'icon.png'),
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  })
  if (bounds.maximized) win.maximize()

  // Links that leave the app (Bambu store, docs…) open in the normal browser.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/.test(url)) void shell.openExternal(url)
    return { action: 'deny' }
  })
  win.webContents.on('will-navigate', (e, url) => {
    if (!isAppUrl(url)) {
      e.preventDefault()
      if (/^https?:/.test(url)) void shell.openExternal(url)
    }
  })
  win.webContents.on('did-fail-load', (_e, code, desc, url) => {
    if (code === -3) return // aborted (e.g. reload)
    void win.loadURL(
      'data:text/html;charset=utf-8,' +
        encodeURIComponent(
          `<body style="font-family:system-ui;background:#151413;color:#eee;display:grid;place-items:center;height:100vh;margin:0">
           <div style="text-align:center"><h2>Can’t reach Peppercase Filament</h2><p>${desc} – check the internet connection.</p>
           <button onclick="location.href='${SITE}'" style="padding:10px 18px;font-size:16px">Try again</button></div></body>`,
        ),
    )
    console.error('load failed', code, desc, url)
  })

  const save = () => {
    if (!win || win.isDestroyed()) return
    const b = win.getNormalBounds()
    fs.writeFileSync(stateFile(), JSON.stringify({ ...b, maximized: win.isMaximized() }))
  }
  win.on('close', save)
  // F5 / Ctrl+R reload (there's no menu bar).
  win.webContents.on('before-input-event', (e, input) => {
    if (input.type === 'keyDown' && (input.key === 'F5' || (input.control && input.key.toLowerCase() === 'r'))) {
      e.preventDefault()
      win.webContents.reload()
    }
  })
  void win.loadURL(SITE)
}

// ---------- Google sign-in through the system browser ----------
// 1. Listen on a random localhost port.  2. Open the app's sign-in page in the default browser with that port and a
// random state.  3. That page signs in with Google and sends the browser to http://127.0.0.1:<port>/callback with
// the Google ID token.  4. We hand the token to the app window, which signs in to Firebase with it.
let pendingSignIn = null

ipcMain.handle('google-sign-in', async () => {
  if (pendingSignIn) pendingSignIn.cancel('Another sign-in started.')
  const state = crypto.randomBytes(16).toString('hex')
  return new Promise((resolve, reject) => {
    const server = http.createServer((req, res) => {
      const u = new URL(req.url, 'http://127.0.0.1')
      if (u.pathname !== '/callback') {
        res.writeHead(404).end()
        return
      }
      const ok = u.searchParams.get('state') === state && u.searchParams.get('id_token')
      res.writeHead(ok ? 200 : 400, { 'Content-Type': 'text/html; charset=utf-8' })
      res.end(
        `<body style="font-family:system-ui;display:grid;place-items:center;height:100vh;margin:0;background:#f6f4f1">
         <div style="text-align:center"><h2>${ok ? '✓ Signed in' : 'Sign-in didn’t work'}</h2>
         <p>${ok ? 'You can close this tab and go back to Peppercase Filament.' : 'Close this tab and try again from the app.'}</p></div></body>`,
      )
      if (ok) finish(null, u.searchParams.get('id_token'))
    })
    const timer = setTimeout(() => finish(new Error('Sign-in timed out – try again.')), 5 * 60 * 1000)
    function finish(err, token) {
      clearTimeout(timer)
      pendingSignIn = null
      server.close()
      if (win && !win.isDestroyed()) {
        if (win.isMinimized()) win.restore()
        win.focus()
      }
      if (err) reject(err)
      else resolve(token)
    }
    pendingSignIn = { cancel: (msg) => finish(new Error(msg)) }
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address()
      const url = new URL(SITE)
      url.searchParams.set('desktop-login', String(port))
      url.searchParams.set('state', state)
      // Tests set PEPPERCASE_TEST_OPEN_FILE to capture the sign-in URL instead of opening a browser.
      if (process.env.PEPPERCASE_TEST_OPEN_FILE) fs.writeFileSync(process.env.PEPPERCASE_TEST_OPEN_FILE, url.toString())
      else void shell.openExternal(url.toString())
    })
  })
})

app.on('second-instance', () => {
  if (win) {
    if (win.isMinimized()) win.restore()
    win.focus()
  }
})

app.whenReady().then(() => {
  Menu.setApplicationMenu(null)
  createWindow()
})
app.on('window-all-closed', () => app.quit())
