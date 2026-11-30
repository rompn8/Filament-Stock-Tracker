import { useEffect, useState } from 'react'
import { onAuthStateChanged, type User } from 'firebase/auth'
import {
  arrayRemove,
  arrayUnion,
  collection,
  doc,
  increment,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  deleteDoc,
} from 'firebase/firestore'
import { auth, db } from './firebase'
import type { Item, LogEntry, LogSource, Pool, Team } from './types'
import type { Timestamp } from 'firebase/firestore'
import { itemLabel } from './types'
import type { CustomEntry } from './catalog'

const lower = (s: string) => s.trim().toLowerCase()

/** onSnapshot that re-subscribes after an error (e.g. access granted a moment later). */
function resilient(subscribe: (onError: (e: Error) => void) => () => void) {
  let unsub = () => {}
  let timer: ReturnType<typeof setTimeout> | undefined
  let stopped = false
  const start = () => {
    unsub = subscribe((e) => {
      console.warn('listener error, retrying', e.message)
      if (!stopped) timer = setTimeout(start, 3000)
    })
  }
  start()
  return () => {
    stopped = true
    clearTimeout(timer)
    unsub()
  }
}

/* ---------- auth ---------- */

export function useAuthUser() {
  const [user, setUser] = useState<User | null | undefined>(undefined)
  useEffect(() => onAuthStateChanged(auth, setUser), [])
  return user
}

/* ---------- teams ---------- */

export function useTeams(email: string | null) {
  const [teams, setTeams] = useState<Team[] | undefined>(undefined)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    if (!email) return
    const q = query(collection(db, 'teams'), where('memberEmails', 'array-contains', lower(email)))
    // Skip a brand-new team until its first save reaches the server (the rules can't see it before that).
    const confirmed = new Set<string>()
    return onSnapshot(
      q,
      { includeMetadataChanges: true },
      (snap) => {
        snap.docs.forEach((d) => !d.metadata.hasPendingWrites && confirmed.add(d.id))
        setTeams(snap.docs.filter((d) => confirmed.has(d.id)).map((d) => ({ id: d.id, ...(d.data() as Omit<Team, 'id'>) })))
      },
      (e) => setError(e.message),
    )
  }, [email])
  return { teams, error }
}

export async function createTeam(user: User, name: string) {
  const ref = doc(collection(db, 'teams'))
  await setDoc(ref, {
    name: name.trim(),
    ownerUid: user.uid,
    ownerEmail: lower(user.email!),
    memberEmails: [lower(user.email!)],
    createdAt: serverTimestamp(),
  })
  return ref.id
}

export const addMember = (teamId: string, email: string) =>
  updateDoc(doc(db, 'teams', teamId), { memberEmails: arrayUnion(lower(email)) })

export const removeMember = (teamId: string, email: string) =>
  updateDoc(doc(db, 'teams', teamId), { memberEmails: arrayRemove(lower(email)) })

export const renameTeam = (teamId: string, name: string) => updateDoc(doc(db, 'teams', teamId), { name: name.trim() })

/* ---------- items ---------- */

export function useItems(teamId: string) {
  const [items, setItems] = useState<Item[] | undefined>(undefined)
  useEffect(
    () =>
      resilient((onError) =>
        onSnapshot(
          collection(db, 'teams', teamId, 'items'),
          (snap) => setItems(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<Item, 'id'>) }))),
          onError,
        ),
      ),
    [teamId],
  )
  return items
}

/** Stable id so the same filament in the same pool is always one record (no duplicates when adding twice). */
export function itemId(pool: Pool, brand: string, material: string, color: string) {
  const slug = (s: string) => lower(s).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
  return [pool, slug(brand), slug(material), slug(color)].join('__')
}

export interface NewItem {
  pool: Pool
  brand: string
  material: string
  color: string
  colorHex: string | null
  qty: number
  minQty: number | null
  notes?: string
}

/**
 * Adds stock. If the item already exists the quantity is added to it; otherwise it is created.
 * Uses an atomic increment + merge so it is safe offline and when two people add at once.
 * `isNew` (from the locally loaded list) decides whether colour/min/notes are written.
 */
export function addStock(teamId: string, who: string, n: NewItem, isNew: boolean, source: LogSource = 'manual') {
  const id = itemId(n.pool, n.brand, n.material, n.color)
  const batch = writeBatch(db)
  batch.set(
    doc(db, 'teams', teamId, 'items', id),
    {
      pool: n.pool,
      brand: n.brand.trim(),
      material: n.material.trim(),
      color: n.color.trim(),
      qty: increment(n.qty),
      updatedAt: serverTimestamp(),
      updatedBy: who,
      ...(isNew ? { colorHex: n.colorHex, minQty: n.minQty, notes: n.notes?.trim() ?? '' } : {}),
    },
    { merge: true },
  )
  if (n.qty !== 0) batch.set(doc(collection(db, 'teams', teamId, 'log')), logFields(id, n, n.qty, source, who))
  // Not awaited: with the offline cache the write applies locally at once and syncs when online.
  void batch.commit()
  return id
}

function logFields(itemId: string, i: Pick<Item, 'brand' | 'material' | 'color' | 'pool' | 'colorHex'>, delta: number, source: LogSource, who: string) {
  return { itemId, label: itemLabel(i), pool: i.pool, colorHex: i.colorHex, delta, source, by: who, at: serverTimestamp() }
}

/**
 * +1 / -1 (or any amount) on an existing item, with a history entry. Never goes below zero.
 * Returns an alert message when this change takes the item below its minimum.
 */
export function adjustQty(teamId: string, who: string, item: Item, delta: number, source: LogSource = 'manual'): string | null {
  const safe = Math.max(delta, -item.qty)
  if (safe === 0) return null
  const batch = writeBatch(db)
  batch.update(doc(db, 'teams', teamId, 'items', item.id), { qty: increment(safe), updatedAt: serverTimestamp(), updatedBy: who })
  batch.set(doc(collection(db, 'teams', teamId, 'log')), logFields(item.id, item, safe, source, who))
  void batch.commit()
  return belowMinimumAlert(item, item.qty + safe)
}

export function belowMinimumAlert(item: Pick<Item, 'qty' | 'minQty' | 'color' | 'onOrder'>, newQty: number): string | null {
  const min = item.minQty ?? 0
  if (!min || newQty >= min || newQty >= item.qty) return null
  const crossedOut = newQty === 0 && item.qty > 0
  const crossedLow = item.qty >= min
  if (!crossedOut && !crossedLow) return null
  const state = newQty === 0 ? 'out of stock' : `low (${newQty} left, minimum ${min})`
  const onOrder = item.onOrder ? ` ${item.onOrder} already on order.` : ' Added to the Order list.'
  return `⚠ ${item.color} is now ${state}.${onOrder}`
}

export function updateItem(teamId: string, who: string, item: Item, patch: Partial<Pick<Item, 'minQty' | 'notes' | 'colorHex' | 'onOrder' | 'shopUrl'>>) {
  void updateDoc(doc(db, 'teams', teamId, 'items', item.id), { ...patch, updatedAt: serverTimestamp(), updatedBy: who })
}

export function deleteItem(teamId: string, item: Item) {
  void deleteDoc(doc(db, 'teams', teamId, 'items', item.id))
}

/* ---------- history ---------- */

export function useLog(teamId: string, max = 200) {
  const [log, setLog] = useState<LogEntry[] | undefined>(undefined)
  useEffect(() => {
    const q = query(collection(db, 'teams', teamId, 'log'), orderBy('at', 'desc'), limit(max))
    return resilient((onError) =>
      onSnapshot(
        q,
        (snap) => setLog(snap.docs.map((d) => ({ id: d.id, ...(d.data({ serverTimestamps: 'estimate' }) as Omit<LogEntry, 'id'>) }))),
        onError,
      ),
    )
  }, [teamId, max])
  return log
}

/* ---------- team catalogue (brands / types / colours you add yourselves) ---------- */

export function useCustomCatalog(teamId: string) {
  const [entries, setEntries] = useState<CustomEntry[]>([])
  useEffect(
    () =>
      resilient((onError) =>
        onSnapshot(
          collection(db, 'teams', teamId, 'catalog'),
          (snap) => setEntries(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<CustomEntry, 'id'>) }))),
          onError,
        ),
      ),
    [teamId],
  )
  return entries
}

export function addCatalogEntry(teamId: string, who: string, e: Omit<CustomEntry, 'id'>) {
  const slug = (s: string) => lower(s).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
  const id = [slug(e.brand), slug(e.material), slug(e.color)].join('__')
  void setDoc(doc(db, 'teams', teamId, 'catalog', id), {
    brand: e.brand.trim(),
    ...(e.family ? { family: e.family.trim() } : {}),
    material: e.material.trim(),
    color: e.color.trim(),
    hex: e.hex,
    by: who,
    at: serverTimestamp(),
  })
}

/* ---------- RFID: individual spools (by Bambu tray UID) and colour corrections ---------- */

export interface SpoolRecord {
  id: string
  itemId: string
  pool: Pool
  label: string
  status: 'in' | 'out'
  at?: Timestamp
  by?: string
}

/** Live record of one physical spool (both of its tags share the same tray UID). */
export function useSpool(teamId: string, trayUid: string | null) {
  const [spool, setSpool] = useState<SpoolRecord | null | undefined>(undefined)
  useEffect(() => {
    setSpool(undefined)
    if (!trayUid) return
    return onSnapshot(
      doc(db, 'teams', teamId, 'spools', trayUid),
      (d) => setSpool(d.exists() ? ({ id: d.id, ...(d.data() as Omit<SpoolRecord, 'id'>) }) : null),
      () => setSpool(null),
    )
  }, [teamId, trayUid])
  return spool
}

export function recordSpool(teamId: string, who: string, trayUid: string, s: Omit<SpoolRecord, 'id' | 'at' | 'by'>) {
  void setDoc(doc(db, 'teams', teamId, 'spools', trayUid), { ...s, at: serverTimestamp(), by: who })
}

export interface TagFix {
  id: string
  /** Set on label entries (any brand); RFID tag fixes are always Bambu Lab */
  brand?: string
  full: string
  color: string
}

/** Team-wide corrections: "tags with this code and colour are actually X". */
export function useTagFixes(teamId: string) {
  const [fixes, setFixes] = useState<Record<string, TagFix>>({})
  useEffect(
    () =>
      resilient((onError) =>
        onSnapshot(
          collection(db, 'teams', teamId, 'tagFixes'),
          (snap) => setFixes(Object.fromEntries(snap.docs.map((d) => [d.id, { id: d.id, ...(d.data() as Omit<TagFix, 'id'>) }]))),
          onError,
        ),
      ),
    [teamId],
  )
  return fixes
}

export const tagFixKey = (variantId: string, colorHex: string) => `${variantId || 'none'}_${colorHex.replace('#', '')}`.replace(/[^A-Za-z0-9_-]/g, '-')

export function saveTagFix(teamId: string, who: string, key: string, fix: Omit<TagFix, 'id'>) {
  void setDoc(doc(db, 'teams', teamId, 'tagFixes', key), { ...fix, by: who, at: serverTimestamp() })
}

/* ---------- ordering ---------- */

/** Ordered spools have arrived: move them from "on order" into stock. */
export function receiveOrder(teamId: string, who: string, item: Item, n = item.onOrder ?? 0) {
  if (n <= 0) return
  const batch = writeBatch(db)
  batch.update(doc(db, 'teams', teamId, 'items', item.id), {
    qty: increment(n),
    onOrder: Math.max(0, (item.onOrder ?? 0) - n),
    updatedAt: serverTimestamp(),
    updatedBy: who,
  })
  batch.set(doc(collection(db, 'teams', teamId, 'log')), logFields(item.id, item, n, 'received', who))
  void batch.commit()
}

export interface ImportRow {
  pool: Pool
  brand: string
  material: string
  color: string
  colorHex: string | null
  qty: number
  minQty: number | null
  onOrder: number
}

/** Sets stock to the imported counts (not added on top) and records the difference in History. */
export function importStock(teamId: string, who: string, rows: ImportRow[], items: Item[]) {
  const batch = writeBatch(db)
  for (const r of rows) {
    const id = itemId(r.pool, r.brand, r.material, r.color)
    const existing = items.find((i) => i.id === id)
    const ref = doc(db, 'teams', teamId, 'items', id)
    const fields = { qty: r.qty, minQty: r.minQty, onOrder: r.onOrder, updatedAt: serverTimestamp(), updatedBy: who }
    if (existing) batch.update(ref, fields)
    else batch.set(ref, { pool: r.pool, brand: r.brand, material: r.material, color: r.color, colorHex: r.colorHex, notes: '', ...fields })
    const delta = r.qty - (existing?.qty ?? 0)
    if (delta !== 0) batch.set(doc(collection(db, 'teams', teamId, 'log')), logFields(id, r, delta, 'import', who))
  }
  return batch.commit()
}

/* ---------- ownership, leaving, deleting ---------- */

export const makeOwner = (teamId: string, email: string) => updateDoc(doc(db, 'teams', teamId), { ownerEmail: lower(email) })

export const leaveTeam = (teamId: string, email: string) => updateDoc(doc(db, 'teams', teamId), { memberEmails: arrayRemove(lower(email)) })

/** Deletes a one-person inventory completely: every subcollection, then the team itself. */
export async function deleteTeamCompletely(teamId: string) {
  const { getDocs } = await import('firebase/firestore')
  for (const sub of ['items', 'spools', 'tagFixes', 'catalog', 'log']) {
    const snap = await getDocs(collection(db, 'teams', teamId, sub))
    for (let i = 0; i < snap.docs.length; i += 400) {
      const batch = writeBatch(db)
      snap.docs.slice(i, i + 400).forEach((d) => batch.delete(d.ref))
      await batch.commit()
    }
  }
  await deleteDoc(doc(db, 'teams', teamId))
}
