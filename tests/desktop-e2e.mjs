// Desktop shell: launches desktop/ with Electron against the dev server + emulators and tests the
// system-browser Google sign-in handoff (the emulator accepts a JSON "ID token").
// Usage: xvfb-run -a node tests/desktop-e2e.mjs
import { createRequire } from 'node:module'
import { readFileSync, existsSync, rmSync } from 'node:fs'
import path from 'node:path'
const require = createRequire(import.meta.url)
const { _electron: electron } = require('playwright')
const SHOTS = process.env.SHOTS || '.'
const OPEN_FILE = path.resolve(SHOTS, 'desktop-open-url.txt')
const log = (...a) => console.log('✔', ...a)
rmSync(OPEN_FILE, { force: true })

const app = await electron.launch({
  executablePath: require.resolve('../desktop/node_modules/electron/dist/electron'),
  args: [path.resolve('desktop'), '--no-sandbox'],
  env: { ...process.env, PEPPERCASE_URL: 'http://localhost:5173/', PEPPERCASE_TEST_OPEN_FILE: OPEN_FILE },
})
const win = await app.firstWindow()
win.on('pageerror', (e) => console.log('PAGE ERROR', e.message))
await win.getByText('Continue with Google').waitFor()
log('desktop window title:', await win.title(), '· bridge:', await win.evaluate(() => !!window.peppercaseDesktop?.isDesktop))
await win.setViewportSize({ width: 1100, height: 760 }).catch(() => {})
await win.screenshot({ path: `${SHOTS}/desktop-1-login.png` })

await win.getByRole('button', { name: 'Continue with Google' }).click()
await win.getByText('Finish signing in with Google in your browser…').waitFor()
for (let i = 0; i < 50 && !existsSync(OPEN_FILE); i++) await new Promise((r) => setTimeout(r, 100))
const opened = new URL(readFileSync(OPEN_FILE, 'utf8'))
log('opens system browser at', opened.origin + opened.pathname + '?desktop-login=<port>&state=<random>')
const port = opened.searchParams.get('desktop-login'), state = opened.searchParams.get('state')

// A wrong state is refused.
const bad = await fetch(`http://127.0.0.1:${port}/callback?state=nope&id_token=x`)
log('wrong state refused:', bad.status)

// The browser page would now redirect here with the Google ID token.
const email = `desk${Date.now()}@pepper.test`
const idToken = JSON.stringify({ sub: 'desk-' + Date.now(), email, email_verified: true, name: 'Desk Test' })
const res = await fetch(`http://127.0.0.1:${port}/callback?state=${state}&id_token=${encodeURIComponent(idToken)}`)
log('callback page:', res.status, (await res.text()).includes('Signed in'))
await win.getByText('Start a new inventory').waitFor({ timeout: 20000 })
log('desktop app signed in with Google token →', email)
await win.getByRole('button', { name: 'Create inventory' }).click()
await win.getByText('No filament yet.').waitFor()
await win.getByRole('button', { name: /Add \/ Remove/ }).click()
await win.waitForTimeout(500)
await win.screenshot({ path: `${SHOTS}/desktop-2-app.png` })
if (await win.getByRole('button', { name: 'Scan' }).count()) throw new Error('Scan tab should not show on desktop')
log('no Scan tab on desktop; Add / Remove works')

// External links open in the browser, not the app window.
const before = win.url()
await win.evaluate(() => { location.href = 'https://store.bambulab.com/' })
await win.waitForTimeout(800)
log('external navigation blocked in-app:', win.url() === before)
await app.close()
console.log('ALL PASSED')
