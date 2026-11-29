// Stage 4: import the Peppercase spreadsheet, minimums, Order tab, alerts.
// Usage: node tests/order-e2e.mjs <inventory.xlsx>   (emulators + `npm run dev:emu` running)
import { createRequire } from 'node:module'
const { chromium, devices } = createRequire(import.meta.url)('playwright')
const XLSX = process.argv[2]
const URL = process.env.APP_URL || 'http://localhost:5173/'
const SHOTS = process.env.SHOTS || '.'
const AUTH = 'http://127.0.0.1:9099'
const log = (...a) => console.log('✔', ...a)
const shot = async (p, n) => { await p.waitForTimeout(450); await p.screenshot({ path: `${SHOTS}/${n}.png` }) }

const b = await chromium.launch()
const page = await (await b.newContext({ ...devices['Galaxy S9+'], viewport: { width: 412, height: 860 }, deviceScaleFactor: 2 })).newPage()
page.on('pageerror', (e) => console.log('PAGE ERROR', e.message))
const email = `order${Date.now()}@pepper.test`
await page.goto(URL)
await page.getByText('Create an account').click()
await page.getByLabel('Email').fill(email)
await page.getByLabel('Password').fill('secret123')
await page.getByRole('button', { name: 'Create account' }).click()
await page.getByText('Verify your email').waitFor()
const codes = await (await fetch(`${AUTH}/emulator/v1/projects/demo-peppercase/oobCodes`)).json()
await fetch(codes.oobCodes.filter((c) => c.email === email).pop().oobLink)
await page.getByRole('button', { name: 'I’ve verified my email' }).click()
await page.getByRole('button', { name: 'Create inventory' }).click()
await page.getByText('No filament yet.').waitFor()

// ---- import ----
await page.getByRole('button', { name: 'Team' }).click()
await page.getByRole('button', { name: 'Import spreadsheet…' }).click()
const sheet = page.getByRole('dialog')
await sheet.locator('input[type=file]').setInputFiles(XLSX)
await sheet.getByText(/From “PLA Basic Inventory” – 30 colours, 58 spools/).waitFor()
const unticked = await sheet.locator('.import-list li').filter({ has: page.locator('input[type=checkbox]:not(:checked)') }).locator('.item-color').allTextContents()
log('import preview: 30 colours, 58 spools; no minimum for', unticked.join(', '))
if (unticked.length !== 6) throw new Error('expected 24 of 30 colours in range')
await sheet.locator('.import-list li', { hasText: 'Light Gray' }).getByText('sheet: “Light Grey”').waitFor()
log('Light Grey → Light Gray mapped')
await sheet.locator('.import-list li', { hasText: 'Pure White' }).locator('input[type=number]').fill('4')
await shot(page, 'order-1-import')
await sheet.getByRole('button', { name: /^Import 31 colours/ }).click()
await sheet.getByText(/Imported 31 colours \(62 spools\)/).waitFor()
log('imported:', (await sheet.locator('.empty p').first().textContent()).trim())
await sheet.getByRole('button', { name: 'Done' }).last().click()

// ---- stock tab ----
await page.getByRole('button', { name: 'Stock' }).click()
const row = (c) => page.locator('.items li').filter({ has: page.locator('.item-color', { hasText: new RegExp('^' + c + '$') }) })
await row('Jade White').locator('.qty').filter({ hasText: /^7$/ }).waitFor()
await row('Gold').getByText('Out of stock').waitFor()
await row('Orange').getByText('2 on order').waitFor()
await row('Yellow').locator('.state.low').waitFor()
const colours = await page.evaluate(() => [getComputedStyle(document.querySelector('.state.out')).backgroundColor, getComputedStyle(document.querySelector('.state.low')).backgroundColor])
log('Out of stock colour', colours[0], '(red) · Low colour', colours[1], '(orange)')
if (await page.getByRole('link', { name: /Shop for/ }).count()) throw new Error('Shop buttons should only be on the Order page')
if (await row('Beige').locator('.state.low').count()) throw new Error('Beige is outside the range')
const banner = await page.locator('.alert-banner').textContent()
log('stock tab:', banner.replace('›', '').trim())
await shot(page, 'order-2-stock')

// ---- order tab ----
await page.getByRole('button', { name: /^Order/ }).click()
const badge = await page.locator('.tab-badge').textContent()
const need = await page.locator('.order-list').first().locator('.item-color').allTextContents()
log(`order tab (badge ${badge}):`, need.join(', '))
await page.locator('.order-list li', { hasText: 'Pure White' }).locator('.order-need b').filter({ hasText: /^1$/ }).waitFor()
log('Siddament Matte Pure White: have 4, min 5 → order 1')
await shot(page, 'order-3-list')
// Shop buttons: only on the Order page, open the brand's page for that exact filament in a new tab.
const gold = page.locator('.order-list li', { hasText: 'Gold' }).getByRole('link', { name: /Shop for Bambu Lab PLA Basic Gold/ })
log('Shop (Gold) →', await gold.getAttribute('href'), '· target', await gold.getAttribute('target'))
const pw = page.locator('.order-list li', { hasText: 'Pure White' }).getByRole('link', { name: /Shop for/ })
log('Shop (Siddament Pure White) →', await pw.getAttribute('href'))
await page.context().route(/bambulab\.com|siddament\.com\.au/, (r) => r.fulfill({ body: '<title>shop</title>shop page' }))
const [tab] = await Promise.all([page.context().waitForEvent('page'), gold.click()])
log('clicking Shop opened a new tab:', tab.url().slice(0, 70), '· app tab still on Order:', await page.getByText('colours below minimum').count() > 0)
await tab.close()
await shot(page, 'order-5-shop')

await page.locator('.order-list li', { hasText: 'Gold' }).getByRole('button', { name: 'Ordered' }).click()
await page.locator('section', { hasText: 'On order' }).locator('li', { hasText: 'Gold' }).waitFor()
log('Gold marked as ordered → moved to On order')
await page.locator('section', { hasText: 'On order' }).locator('li', { hasText: 'Orange' }).getByRole('button', { name: 'Arrived' }).click()
await page.getByText('2 × Orange added to stock.').waitFor()
log('Orange arrived → added to stock')

// ---- alert when stock drops below minimum ----
await page.getByRole('button', { name: 'Stock' }).click()
await row('Light Gray').getByRole('button', { name: 'Remove one Light Gray' }).click()
await row('Light Gray').locator('.qty').filter({ hasText: /^2$/ }).waitFor()
await row('Light Gray').getByRole('button', { name: 'Remove one Light Gray' }).click()
await row('Light Gray').locator('.qty').filter({ hasText: /^1$/ }).waitFor()
if (await page.locator('.toast').count()) throw new Error('Light Gray has no minimum – no alert expected')
await row('Red').getByRole('button', { name: 'Remove one Red' }).click()
await row('Red').locator('.qty').filter({ hasText: /^2$/ }).waitFor()
await row('Red').getByRole('button', { name: 'Remove one Red' }).click()
await page.locator('.toast', { hasText: 'Red is now low (1 left, minimum 2)' }).waitFor()
log('alert:', await page.locator('.toast').textContent())

// ---- item sheet minimum ----
await row('Black').locator('.item-main').click()
const s2 = page.getByRole('dialog')
for (let i = 0; i < 6; i++) await s2.getByRole('button', { name: 'Minimum to keep: one more' }).click()
await s2.getByText('Order 1 to get back to 8').waitFor()
log('set Black minimum to 8 in its sheet → needs 1')
await shot(page, 'order-4-item')
await s2.getByRole('button', { name: 'Done' }).click()

await page.getByRole('button', { name: 'History' }).click()
await page.locator('.log li').nth(20).waitFor()
log('history has the import entries')
await b.close()
console.log('ALL PASSED')
