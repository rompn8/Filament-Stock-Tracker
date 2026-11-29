// End-to-end check against emulators + dev server (npm run emulators; npm run dev:emu)
import { createRequire } from 'node:module'
const { chromium, devices } = createRequire(import.meta.url)('playwright')
const URL = process.env.APP_URL || 'http://localhost:5173/'
const SHOTS = process.env.SHOTS || '.'
const AUTH = 'http://127.0.0.1:9099'
const phone = { ...devices['Galaxy S9+'], viewport: { width: 412, height: 860 }, deviceScaleFactor: 2 }
const log = (...a) => console.log('✔', ...a)

async function verify(email) {
  const r = await (await fetch(`${AUTH}/emulator/v1/projects/demo-peppercase/oobCodes`)).json()
  const code = r.oobCodes.filter((c) => c.email === email && c.requestType === 'VERIFY_EMAIL').pop()
  await fetch(code.oobLink)
}
async function signUp(page, email) {
  await page.goto(URL)
  await page.getByText('Create an account').click()
  await page.getByLabel('Email').fill(email)
  await page.getByLabel('Password').fill('secret123')
  await page.getByRole('button', { name: 'Create account' }).click()
  await page.getByText('Verify your email').waitFor()
  await verify(email)
  await page.getByRole('button', { name: 'I’ve verified my email' }).click()
}

const b = await chromium.launch()
await fetch(`${AUTH}/emulator/v1/projects/demo-peppercase/accounts`, { method: 'DELETE' })
await fetch('http://127.0.0.1:8080/emulator/v1/projects/demo-peppercase/databases/(default)/documents', { method: 'DELETE' })

const A = await (await b.newContext(phone)).newPage()
A.on('console', (m) => ['error','warning'].includes(m.type()) && console.log('CONSOLE A', m.text().slice(0, 400)))
A.on('pageerror', (e) => console.log('PAGE ERROR A', e.message))
await A.goto(URL)
await A.getByRole('heading', { name: 'Sign in' }).waitFor()
await A.screenshot({ path: `${SHOTS}/1-login.png` })
log('login screen')

// wrong password message
await A.getByLabel('Email').fill('nobody@pepper.test'); await A.getByLabel('Password').fill('wrongpass')
await A.getByRole('button', { name: 'Sign in' }).click()
await A.getByRole('alert').waitFor(); log('bad login shows error:', await A.getByRole('alert').textContent())

await signUp(A, 'owner@pepper.test')
await A.getByText('Start a new inventory').waitFor(); log('owner verified → team setup')
await A.getByRole('button', { name: 'Create inventory' }).click()
await A.getByText('No filament yet.').waitFor(); log('team created, empty stock')

async function add(page, { pool, brand, material, color, hex, qty }) {
  await page.getByRole('button', { name: '+ Add' }).click()
  const s = page.getByRole('dialog')
  if (pool === 'personal') await s.getByRole('button', { name: 'Personal' }).click()
  if (brand) await s.getByLabel('Brand').fill(brand)
  if (material) await s.getByLabel('Type').fill(material)
  await s.getByLabel('Colour name').fill(color)
  await s.locator('input[type=color]').fill(hex)
  for (let i = 1; i < qty; i++) await s.getByRole('button', { name: 'One more' }).click()
  await s.getByRole('button', { name: /^Add \d/ }).click()
}
await add(A, { color: 'Jade White', hex: '#ffffff', qty: 3 })
await add(A, { color: 'Black', hex: '#000000', qty: 2 })
await add(A, { color: 'Jade White', hex: '#ffffff', qty: 1 }) // merges → 4
await add(A, { pool: 'personal', brand: 'Polymaker', material: 'PolyTerra PLA', color: 'Forest Green', hex: '#2e6b3a', qty: 1 })
const row = (page, color) => page.locator('.items li', { hasText: color })
await row(A, 'Jade White').locator('.qty').filter({ hasText: '4' }).waitFor()
log('adding same filament twice merges: Jade White = 4')
await row(A, 'Black').getByRole('button', { name: 'Remove one Black' }).click()
await row(A, 'Black').locator('.qty').filter({ hasText: '1' }).waitFor(); log('minus works: Black = 1')
await A.screenshot({ path: `${SHOTS}/2-stock.png` })

// owner invites partner
await A.getByRole('button', { name: 'Team' }).click()
await A.getByPlaceholder('partner@email.com').fill('Partner@pepper.test')
await A.getByRole('button', { name: 'Add', exact: true }).click()
await A.getByText('partner@pepper.test', { exact: true }).waitFor(); log('partner invited')
await A.screenshot({ path: `${SHOTS}/4-team.png` })
await A.getByRole('button', { name: 'Stock' }).click()

// partner signs up on a second phone and sees the same stock
const B = await (await b.newContext(phone)).newPage()
B.on('pageerror', (e) => console.log('PAGE ERROR B', e.message))
await signUp(B, 'partner@pepper.test')
await row(B, 'Jade White').locator('.qty').filter({ hasText: '4' }).waitFor(); log('partner sees shared stock')
await row(B, 'Jade White').getByRole('button', { name: 'Remove one Jade White' }).click()
await row(A, 'Jade White').locator('.qty').filter({ hasText: '3' }).waitFor(); log('partner change appears live on owner phone')

// stranger gets their own empty space, not ours
const C = await (await b.newContext(phone)).newPage()
await signUp(C, 'stranger@x.test')
await C.getByText('Start a new inventory').waitFor(); log('stranger cannot see Peppercase stock')

// filters + search + detail sheet
await A.getByRole('tab', { name: 'Personal' }).click()
await A.getByText('Forest Green').waitFor()
if (await row(A, 'Jade White').count()) throw new Error('filter failed')
await A.getByRole('tab', { name: 'All' }).click()
await A.getByPlaceholder(/Search/).fill('black'); await A.waitForTimeout(200)
if ((await A.locator('.items li').count()) !== 1) throw new Error('search failed'); log('pool filter + search work')
await A.getByPlaceholder(/Search/).fill('')
await row(A, 'Jade White').locator('.item-main').click()
await A.getByRole('dialog').getByText('spools').waitFor(); await A.waitForTimeout(500)
await A.screenshot({ path: `${SHOTS}/3-detail.png` })
await A.getByRole('dialog').getByRole('button', { name: 'Done' }).click()

await A.getByRole('button', { name: 'History' }).click()
await A.locator('.log li').nth(5).waitFor()
log('history entries:', await A.locator('.log li').count(), '| latest by:', (await A.locator('.log li').first().textContent()).slice(0, 60))
await A.screenshot({ path: `${SHOTS}/5-history.png` })

// offline: change while offline, then reconnect and confirm partner receives it
await A.getByRole('button', { name: 'Stock' }).click()
await A.context().setOffline(true)
await row(A, 'Black').getByRole('button', { name: 'Add one Black' }).click()
await row(A, 'Black').locator('.qty').filter({ hasText: '2' }).waitFor(); log('works offline (local update)')
await A.context().setOffline(false)
await row(B, 'Black').locator('.qty').filter({ hasText: '2' }).waitFor({ timeout: 20000 }); log('offline change synced after reconnect')

// sign out / back in persists
await A.reload(); await row(A, 'Black').waitFor(); log('stays signed in after reload')
await b.close()
console.log('ALL PASSED')
