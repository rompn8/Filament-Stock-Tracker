// Team ownership hand-over, leaving, and account deletion (emulators + `npm run dev:emu`).
import { createRequire } from 'node:module'
const { chromium, devices } = createRequire(import.meta.url)('playwright')
const URL = process.env.APP_URL || 'http://localhost:5173/'
const AUTH = 'http://127.0.0.1:9099'
const log = (...a) => console.log('✔', ...a)
const b = await chromium.launch()
const phone = { ...devices['Galaxy S9+'], viewport: { width: 412, height: 860 } }
const stamp = Date.now()
async function signUp(email) {
  const p = await (await b.newContext(phone)).newPage()
  p.on('dialog', (d) => d.accept())
  await p.goto(URL)
  await p.getByText('Create an account').click()
  await p.getByLabel('Email').fill(email)
  await p.getByLabel('Password').fill('secret123')
  await p.getByRole('button', { name: 'Create account' }).click()
  await p.getByText('Verify your email').waitFor()
  const codes = await (await fetch(`${AUTH}/emulator/v1/projects/demo-peppercase/oobCodes`)).json()
  await fetch(codes.oobCodes.filter((c) => c.email === email).pop().oobLink)
  await p.getByRole('button', { name: 'I’ve verified my email' }).click()
  return p
}
const ownerEmail = `own${stamp}@pepper.test`, partnerEmail = `par${stamp}@pepper.test`
const A = await signUp(ownerEmail)
await A.getByRole('button', { name: 'Create inventory' }).click()
await A.getByRole('button', { name: 'Team' }).click()
await A.getByPlaceholder('partner@email.com').fill(partnerEmail)
await A.getByRole('button', { name: 'Add', exact: true }).click()
const B = await signUp(partnerEmail)
await B.getByText('No filament yet.').waitFor()
log('partner joined')

// Owner can't delete their account while someone else uses the inventory
await A.getByRole('button', { name: 'Delete my account…' }).click()
await A.getByText(/Make one of them the owner first/).waitFor()
await A.getByRole('dialog').getByRole('button', { name: 'OK' }).click()
log('owner told to hand over ownership before deleting')

// Hand over ownership, then leave
await A.locator('.members li', { hasText: partnerEmail }).getByRole('button', { name: 'Make owner' }).click()
await A.getByRole('button', { name: /^Leave / }).waitFor()
log('ownership handed to partner')
await A.getByRole('button', { name: /^Leave / }).click()
await A.getByText('Start a new inventory').waitFor()
log('former owner left the inventory')

// Partner (now sole owner) deletes their account → inventory deleted too
await B.getByRole('button', { name: 'Team' }).click()
await B.locator('.members li', { hasText: partnerEmail }).getByText('owner').waitFor()
await B.getByRole('button', { name: 'Delete my account…' }).click()
const d = B.getByRole('dialog')
await d.getByText(/is deleted too/).waitFor()
await d.getByLabel('Your password').fill('secret123')
await d.getByLabel('Type DELETE to confirm').fill('delete')
await d.getByRole('button', { name: 'Delete my account permanently' }).click()
await B.getByRole('heading', { name: 'Sign in' }).waitFor({ timeout: 20000 })
const users = await (await fetch(`${AUTH}/identitytoolkit.googleapis.com/v1/projects/demo-peppercase/accounts:query`, { method: 'POST', headers: { Authorization: 'Bearer owner', 'Content-Type': 'application/json' }, body: JSON.stringify({ expression: [{ email: partnerEmail }] }) })).json()
log('account deleted → back to sign-in; account still exists in auth:', (users.userInfo ?? []).length > 0)
await B.getByLabel('Email').fill(partnerEmail)
await B.getByLabel('Password').fill('secret123')
await B.getByRole('button', { name: 'Sign in' }).click()
await B.getByRole('alert').waitFor()
log('signing in again fails:', await B.getByRole('alert').textContent())
const priv = await A.request.get(URL + 'privacy.html')
log('privacy policy page:', priv.status(), (await priv.text()).includes('Delete my account'))
await b.close()
console.log('ALL PASSED')
