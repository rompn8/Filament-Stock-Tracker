// Run with emulators up: npm run test:rules
import { test, before, after, beforeEach } from 'node:test'
import { readFileSync } from 'node:fs'
import { initializeTestEnvironment, assertFails, assertSucceeds } from '@firebase/rules-unit-testing'
import { doc, getDoc, setDoc, updateDoc, deleteDoc, collection, addDoc, query, where, getDocs, arrayUnion, increment, serverTimestamp } from 'firebase/firestore'

let env
const owner = { sub: 'owner', email: 'owner@pepper.test', email_verified: true }
const partner = { sub: 'partner', email: 'Partner@pepper.test', email_verified: true }
const stranger = { sub: 'stranger', email: 'stranger@x.test', email_verified: true }
const impostor = { sub: 'imp', email: 'partner@pepper.test', email_verified: false }
const as = (u) => env.authenticatedContext(u.sub, { email: u.email, email_verified: u.email_verified }).firestore()
const item = { pool: 'business', brand: 'Bambu Lab', material: 'PLA Basic', color: 'Jade White', colorHex: '#FFFFFF', qty: 2, minQty: null, notes: '' }

before(async () => {
  env = await initializeTestEnvironment({ projectId: 'demo-rules', firestore: { rules: readFileSync('firestore.rules', 'utf8'), host: '127.0.0.1', port: 8080 } })
})
after(() => env.cleanup())
beforeEach(async () => {
  await env.clearFirestore()
  await env.withSecurityRulesDisabled(async (c) => {
    await setDoc(doc(c.firestore(), 'teams/t1'), { name: 'Peppercase', ownerUid: 'owner', ownerEmail: 'owner@pepper.test', memberEmails: ['owner@pepper.test', 'partner@pepper.test'] })
    await setDoc(doc(c.firestore(), 'teams/t1/items/i1'), item)
  })
})

test('members can read team, items and log; query by email works', async () => {
  await assertSucceeds(getDoc(doc(as(partner), 'teams/t1')))
  await assertSucceeds(getDoc(doc(as(partner), 'teams/t1/items/i1')))
  await assertSucceeds(getDocs(query(collection(as(partner), 'teams'), where('memberEmails', 'array-contains', 'partner@pepper.test'))))
})
test('strangers and unverified impostors are locked out', async () => {
  for (const u of [stranger, impostor]) {
    await assertFails(getDoc(doc(as(u), 'teams/t1')))
    await assertFails(getDoc(doc(as(u), 'teams/t1/items/i1')))
    await assertFails(updateDoc(doc(as(u), 'teams/t1/items/i1'), { qty: 9 }))
  }
  await assertFails(getDoc(doc(env.unauthenticatedContext().firestore(), 'teams/t1/items/i1')))
})
test('members can add/remove stock but not go negative or write junk', async () => {
  const db = as(partner)
  await assertSucceeds(updateDoc(doc(db, 'teams/t1/items/i1'), { qty: increment(-2) }))
  await assertFails(updateDoc(doc(db, 'teams/t1/items/i1'), { qty: increment(-1) }))
  await assertFails(updateDoc(doc(db, 'teams/t1/items/i1'), { qty: 1.5 }))
  await assertFails(updateDoc(doc(db, 'teams/t1/items/i1'), { pool: 'personal' }))
  await assertSucceeds(setDoc(doc(db, 'teams/t1/items/new'), { ...item, color: 'Black', qty: increment(3) }, { merge: true }))
  await assertFails(setDoc(doc(db, 'teams/t1/items/bad'), { ...item, brand: '' }))
})
test('history is append-only and signed by the writer', async () => {
  const db = as(partner)
  const ok = await assertSucceeds(addDoc(collection(db, 'teams/t1/log'), { itemId: 'i1', delta: -1, by: 'partner@pepper.test', at: serverTimestamp() }))
  await assertFails(addDoc(collection(db, 'teams/t1/log'), { itemId: 'i1', delta: -1, by: 'owner@pepper.test' }))
  await assertFails(updateDoc(ok, { delta: 5 }))
  await assertFails(deleteDoc(ok))
  await assertFails(deleteDoc(doc(as(owner), 'teams/t1/log/' + ok.id))) // owner can't either while others are in the team
})
test('only the owner manages members; anyone verified can create their own team', async () => {
  await assertFails(updateDoc(doc(as(partner), 'teams/t1'), { memberEmails: arrayUnion('x@y.z') }))
  await assertSucceeds(updateDoc(doc(as(owner), 'teams/t1'), { memberEmails: arrayUnion('x@y.z') }))
  await assertFails(updateDoc(doc(as(owner), 'teams/t1'), { memberEmails: ['partner@pepper.test'] })) // can't remove self as owner
  await assertSucceeds(setDoc(doc(as(stranger), 'teams/t2'), { name: 'Mine', ownerUid: 'stranger', ownerEmail: 'stranger@x.test', memberEmails: ['stranger@x.test'] }))
  await assertFails(setDoc(doc(as(stranger), 'teams/t3'), { name: 'Sneaky', ownerUid: 'stranger', ownerEmail: 'stranger@x.test', memberEmails: ['stranger@x.test', 'owner@pepper.test'] }))
  await assertFails(setDoc(doc(as(impostor), 'teams/t4'), { name: 'x', ownerUid: 'imp', ownerEmail: 'partner@pepper.test', memberEmails: ['partner@pepper.test'] }))
})

test('team catalogue: members add colours, strangers cannot, junk rejected', async () => {
  const entry = { brand: 'Siddament', material: 'TPU 85A', color: 'Ocean Blue', hex: '#2255AA', by: 'partner@pepper.test' }
  await assertSucceeds(setDoc(doc(as(partner), 'teams/t1/catalog/x'), entry))
  await assertSucceeds(getDocs(collection(as(owner), 'teams/t1/catalog')))
  await assertFails(setDoc(doc(as(stranger), 'teams/t1/catalog/y'), entry))
  await assertFails(getDocs(collection(as(stranger), 'teams/t1/catalog')))
  await assertFails(setDoc(doc(as(partner), 'teams/t1/catalog/z'), { ...entry, hex: 'blue' }))
  await assertFails(setDoc(doc(as(partner), 'teams/t1/catalog/z'), { ...entry, color: '' }))
})

test('RFID spool records and tag corrections: members only, validated', async () => {
  const spool = { itemId: 'business__bambu-lab__pla-basic__jade-white', pool: 'business', label: 'PLA Basic Jade White', status: 'in', by: 'partner@pepper.test' }
  await assertSucceeds(setDoc(doc(as(partner), 'teams/t1/spools/D5FFF405C1BE4713'), spool))
  await assertSucceeds(updateDoc(doc(as(owner), 'teams/t1/spools/D5FFF405C1BE4713'), { status: 'out' }))
  await assertFails(setDoc(doc(as(partner), 'teams/t1/spools/x'), { ...spool, status: 'lost' }))
  await assertFails(setDoc(doc(as(stranger), 'teams/t1/spools/y'), spool))
  await assertFails(getDoc(doc(as(stranger), 'teams/t1/spools/D5FFF405C1BE4713')))
  await assertSucceeds(setDoc(doc(as(partner), 'teams/t1/tagFixes/A00-A0_FF6A13'), { full: 'PLA Basic', color: 'Pink' }))
  await assertFails(setDoc(doc(as(stranger), 'teams/t1/tagFixes/A00-A0_FF6A13'), { full: 'PLA Basic', color: 'Pink' }))
})

test('minimum and on-order must be whole, non-negative numbers', async () => {
  const db = as(partner)
  await assertSucceeds(updateDoc(doc(db, 'teams/t1/items/i1'), { minQty: 2, onOrder: 3 }))
  await assertFails(updateDoc(doc(db, 'teams/t1/items/i1'), { onOrder: -1 }))
  await assertFails(updateDoc(doc(db, 'teams/t1/items/i1'), { onOrder: 1.5 }))
  await assertFails(updateDoc(doc(db, 'teams/t1/items/i1'), { minQty: -2 }))
})

test('ownership hand-over, leaving, and deleting a one-person inventory', async () => {
  // a member can leave, but not remove others or change anything else
  await assertFails(updateDoc(doc(as(partner), 'teams/t1'), { memberEmails: ['partner@pepper.test'] }))
  await assertFails(updateDoc(doc(as(partner), 'teams/t1'), { memberEmails: ['owner@pepper.test'], name: 'Mine' }))
  await assertFails(deleteDoc(doc(as(owner), 'teams/t1'))) // not alone yet
  // owner hands ownership to the partner
  await assertFails(updateDoc(doc(as(owner), 'teams/t1'), { ownerEmail: 'stranger@x.test' }))
  await assertSucceeds(updateDoc(doc(as(owner), 'teams/t1'), { ownerEmail: 'partner@pepper.test' }))
  await assertFails(updateDoc(doc(as(owner), 'teams/t1'), { name: 'x' })) // no longer owner
  await assertSucceeds(updateDoc(doc(as(partner), 'teams/t1'), { name: 'Peppercase 2' })) // new owner
  // former owner leaves
  await assertSucceeds(updateDoc(doc(as(owner), 'teams/t1'), { memberEmails: ['partner@pepper.test'] }))
  await assertFails(getDoc(doc(as(owner), 'teams/t1/items/i1')))
  // sole owner can clear and delete the inventory
  await assertSucceeds(deleteDoc(doc(as(partner), 'teams/t1/items/i1')))
  await assertSucceeds(deleteDoc(doc(as(partner), 'teams/t1')))
})
