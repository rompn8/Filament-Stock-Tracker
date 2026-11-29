import type { Timestamp } from 'firebase/firestore'

export type Pool = 'business' | 'personal'

export const POOL_LABEL: Record<Pool, string> = { business: 'Peppercase', personal: 'Personal' }

export interface Team {
  id: string
  name: string
  ownerUid: string
  ownerEmail: string
  memberEmails: string[]
}

export interface Item {
  id: string
  pool: Pool
  brand: string
  material: string
  color: string
  colorHex: string | null
  qty: number
  minQty: number | null
  notes: string
  updatedAt?: Timestamp
  updatedBy?: string
}

export type LogSource = 'manual' | 'rfid' | 'import' | 'edit'

export interface LogEntry {
  id: string
  itemId: string
  label: string
  pool: Pool
  colorHex: string | null
  delta: number
  source: LogSource
  by: string
  at?: Timestamp
}

export const itemLabel = (i: Pick<Item, 'brand' | 'material' | 'color'>) => `${i.brand} ${i.material} – ${i.color}`
