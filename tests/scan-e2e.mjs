// Scan flow against emulators + dev server with the fake NFC reader (?fakenfc), feeding real tag dumps.
// Usage: node tests/scan-e2e.mjs <Bambu-Lab-RFID-Library dir>
import { createRequire } from 'node:module'
import { readFileSync } from 'node:fs'
import { execSync } from 'node:child_process'
const { chromium, devices } = createRequire(import.meta.url)('playwright')
const LIB = process.argv[2]
const URL = (process.env.APP_URL || 'http://localhost:5173/') + '?fakenfc'
const SHOTS = process.env.SHOTS || '.'
const AUTH = 'http://127.0.0.1:9099'
const log = (...a) => console.log('✔', ...a)
const dump = (folder) => {
  const f = execSync(`find "${LIB}/${folder}" -name '*-dump.json' | sort | head -1`).toString().trim()
  return JSON.parse(readFileSync(f, 'utf8')).blocks
}

const b = await chromium.launch()
const page = await (await b.newContext({ ...devices['Galaxy S9+'], viewport: { width: 412, height: 860 }, deviceScaleFactor: 2 })).newPage()
page.on('pageerror', (e) => console.log('PAGE ERROR', e.message))
const email = `scan${Date.now()}@pepper.test`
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

await page.getByRole('button', { name: 'Scan' }).click()
await page.getByText('Ready to scan').waitFor()
await page.waitForTimeout(450); await page.screenshot({ path: `${SHOTS}/scan-1-ready.png` })
log('scan tab ready')

const sheet = page.getByRole('dialog')
const jade = dump('PLA/PLA Basic/Jade White')
await page.evaluate((bl) => window.__fakeScan(bl), jade)
await sheet.getByText('Jade White', { exact: true }).waitFor()
await sheet.getByText('New spool').waitFor()
await page.waitForTimeout(450); await page.screenshot({ path: `${SHOTS}/scan-2-new.png` })
await sheet.getByRole('button', { name: /＋ Add 1/ }).click()
await page.locator('.log li', { hasText: 'Added Jade White (PLA Basic) to Peppercase' }).waitFor()
log('new spool recognised as PLA Basic Jade White and added')

await page.evaluate((bl) => window.__fakeScan(bl), jade)
await sheet.getByText(/already in Peppercase stock/).waitFor()
await page.waitForTimeout(450); await page.screenshot({ path: `${SHOTS}/scan-3-instock.png` })
await sheet.getByRole('button', { name: /Remove 1 \(going into use\)/ }).click()
await page.locator('.log li', { hasText: 'Removed Jade White' }).waitFor()
log('same spool scanned again → offered Remove → removed')

// Library tag filed as "Pink" carries Orange's data: correct it once, then it's remembered.
const pink = dump('PLA/PLA Basic/Pink')
await page.evaluate((bl) => window.__fakeScan(bl), pink)
const first = await sheet.locator('.confirm-color').textContent()
await sheet.getByRole('button', { name: 'Wrong colour or type?' }).click()
await sheet.locator('.color-tile', { has: page.locator('.tile-name', { hasText: /^Pink$/ }) }).click()
await sheet.locator('.confirm-color', { hasText: /^Pink$/ }).waitFor()
await sheet.getByRole('button', { name: 'Cancel' }).click()
await page.evaluate((bl) => window.__fakeScan(bl), pink)
await sheet.locator('.confirm-color', { hasText: /^Pink$/ }).waitFor()
log(`correction remembered: tag first matched "${first}", now "Pink"`)
await sheet.getByRole('button', { name: /＋ Add 1/ }).click()

// Other materials / dual colour
for (const [folder, expect] of [['PETG/PETG HF/Black', 'Black'], ['PLA/PLA Silk Multi-Color/Gilded Rose', 'Gilded Rose'], ['TPU/TPU for AMS/Blue', 'Blue']]) {
  const bl = dump(folder)
  await page.evaluate((x) => window.__fakeScan(x), bl)
  const name = await sheet.locator('.confirm-color').textContent()
  const line = await sheet.locator('.detail-head > div > div').nth(1).textContent()
  if (name !== expect) throw new Error(`${folder}: got ${name}`)
  log(`${folder} → ${line} / ${name}`)
  if (folder.includes('Gilded')) await page.waitForTimeout(450); await page.screenshot({ path: `${SHOTS}/scan-4-dual.png` })
  await sheet.getByRole('button', { name: /＋ Add 1/ }).click()
  await page.locator('.log li').first().waitFor()
}

await page.evaluate(() => window.__fakeScanError('Lost the tag – hold the phone still on the spool’s side for a second.'))
await page.getByText(/Lost the tag/).waitFor()
log('scan errors shown')
await page.waitForTimeout(450); await page.screenshot({ path: `${SHOTS}/scan-5-session.png` })

await page.getByRole('button', { name: 'Stock' }).click()
await page.locator('.items li', { hasText: 'Gilded Rose' }).waitFor()
await page.getByRole('button', { name: 'History' }).click()
await page.locator('.log li').nth(5).waitFor()
log('stock + history updated from scans')
await b.close()
console.log('ALL PASSED')
