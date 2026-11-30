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
  /** Spools ordered but not yet arrived */
  onOrder?: number
  /** Team's own shop link for this filament (e.g. the AU refill page), used by the Shop button */
  shopUrl?: string
  notes: string
  updatedAt?: Timestamp
  updatedBy?: string
}

export type LogSource = 'manual' | 'rfid' | 'label' | 'import' | 'edit' | 'received'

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

/** Stock health against the minimum: out (none left), low (below minimum), ok, or untracked (no minimum set). */
export type StockState = 'out' | 'low' | 'ok' | 'untracked'
export function stockState(i: Pick<Item, 'qty' | 'minQty'>): StockState {
  if (!i.minQty) return 'untracked'
  if (i.qty <= 0) return 'out'
  return i.qty < i.minQty ? 'low' : 'ok'
}
/** Spools to order to get back to the minimum, after what is already on order. */
export const toOrder = (i: Pick<Item, 'qty' | 'minQty' | 'onOrder'>) => Math.max(0, (i.minQty ?? 0) - i.qty - (i.onOrder ?? 0))
