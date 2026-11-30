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

// ---- label photos (fake camera feeds what ML Kit read from the user's real labels) ----
const shutter = async () => { await page.getByRole('button', { name: 'Take photo' }).click() }
const label = async (read) => { await page.evaluate((r) => window.__fakeLabel(r), read); await page.getByRole('button', { name: 'Photograph a label' }).click(); await shutter() }
// Choosing the Label photo tab opens the camera immediately.
await page.evaluate((r) => window.__fakeLabel(r), { barcodes: [{ format: 'CODE_128', value: '6975337032533' }], text: 'Bambu Lab PLA Basic\nWith Spool Blue\n10601\nSKU: A00-B9-1.75-1000-SPL' })
await page.getByRole('tab', { name: 'Label photo' }).click()
await page.getByRole('dialog', { name: 'Camera' }).waitFor()
await page.waitForTimeout(300); await page.screenshot({ path: `${SHOTS}/label-0-camera.png` })
await shutter()
await sheet.getByText('Identified by Bambu SKU A00-B9.').waitFor()
await sheet.locator('.confirm-color', { hasText: /^Blue$/ }).waitFor()
await page.waitForTimeout(450); await page.screenshot({ path: `${SHOTS}/label-1-bambu.png` })
await sheet.getByRole('button', { name: /＋ Add 1/ }).click()
await page.locator('.log li', { hasText: 'Added 1 × Blue (PLA Basic) to Peppercase' }).waitFor()
log('Label photo tab opens the in-app camera at once; shutter → PLA Basic Blue (SKU A00-B9) shown directly → added')

await label({ barcodes: [], text: 'SIDDAMENT\nPETG White\nPRINT : 210-240°C\nBED : 0-70°C\nLOT:16260710CC13\n7.003\n1.75mm 1KG' })
await sheet.getByText('Which one is it?').waitFor()
const options = await sheet.locator('.pick-list .pick-title').allTextContents()
await page.waitForTimeout(450); await page.screenshot({ path: `${SHOTS}/label-2-choose.png` })
await sheet.locator('.pick-list button', { hasText: 'Pure White' }).click()
await sheet.getByRole('button', { name: /＋ Add 1/ }).click()
await page.locator('.log li', { hasText: 'Added 1 × Pure White (PETG)' }).waitFor()
log('Siddament "PETG White" label → offered', options.join(', '), '→ chose Pure White')
await label({ barcodes: [], text: 'SIDDAMENT smudged 7.003' })
await sheet.getByText('Identified by your earlier choice for this label.').waitFor()
await sheet.locator('.confirm-color', { hasText: /^Pure White$/ }).waitFor()
log('same label again (only "7.003" readable) → remembered as Siddament PETG Pure White')
await sheet.getByRole('button', { name: /Remove 1/ }).click()

await label({ barcodes: [{ format: 'QR_CODE', value: 'https://e.bambulab.com/t?c=x' }], text: 'Acme Filaments Space Teal' })
await page.getByRole('alert').getByText(/Couldn’t identify this filament/).waitFor()
await page.waitForTimeout(300); await page.screenshot({ path: `${SHOTS}/label-3-retry.png` })
await page.getByRole('button', { name: 'Retry' }).click()
await page.getByRole('button', { name: 'Take photo' }).waitFor()
log('unidentified label → Retry button → back to live camera')
await page.getByRole('button', { name: 'Close camera' }).click()
await page.getByRole('tab', { name: 'RFID tag' }).click()

await page.getByRole('button', { name: 'Stock' }).click()
await page.locator('.items li', { hasText: 'Gilded Rose' }).waitFor()
await page.getByRole('button', { name: 'History' }).click()
await page.locator('.log li').nth(5).waitFor()
log('stock + history updated from scans')
await b.close()
console.log('ALL PASSED')
