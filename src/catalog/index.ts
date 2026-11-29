import bambuRaw from './bambu.json'
import { OTHER_BRANDS } from './brands'
import type { Item } from '../types'

export const BAMBU = 'Bambu Lab'

export interface CatColor {
  name: string
  hex: string
  hex2?: string
  /** Bambu product code, e.g. 10100 */
  code?: string
  /** Bambu RFID variant ids, e.g. A00-W1 (used by the scanner in stage 3) */
  variants?: string[]
  /** Bambu RFID material id, e.g. GFA00 */
  materialId?: string
  /** Added by your team rather than preloaded */
  custom?: boolean
}

export interface CustomEntry {
  id: string
  brand: string
  material: string
  color: string
  hex: string
}

interface BambuRow { m: string; c: string; h: string; h2?: string; code?: string; v: string[]; id: string }
const bambu = bambuRaw as BambuRow[]

/** brand → type → colours, insertion-ordered (presets first, in their curated order). */
export type Catalog = Map<string, Map<string, CatColor[]>>

const key = (s: string) => s.trim().toLowerCase()

function put(cat: Catalog, brand: string, type: string, color: CatColor) {
  const bk = [...cat.keys()].find((b) => key(b) === key(brand)) ?? brand
  if (!cat.has(bk)) cat.set(bk, new Map())
  const types = cat.get(bk)!
  const tk = [...types.keys()].find((t) => key(t) === key(type)) ?? type
  if (!types.has(tk)) types.set(tk, [])
  const list = types.get(tk)!
  if (!list.some((c) => key(c.name) === key(color.name))) list.push(color)
}

const presets: Catalog = (() => {
  const cat: Catalog = new Map()
  for (const r of bambu)
    put(cat, BAMBU, r.m, { name: r.c, hex: r.h, hex2: r.h2, code: r.code, variants: r.v, materialId: r.id })
  for (const [brand, types] of Object.entries(OTHER_BRANDS))
    for (const [type, colors] of Object.entries(types)) for (const col of colors) put(cat, brand, type, { ...col })
  return cat
})()

/** Presets + the team's own additions + anything already in stock (so nothing is ever missing from the menus). */
export function buildCatalog(custom: CustomEntry[], items: Item[]): Catalog {
  const cat: Catalog = new Map([...presets].map(([b, t]) => [b, new Map([...t].map(([n, c]) => [n, [...c]]))]))
  const extra = [
    ...custom,
    ...items.map((i) => ({ brand: i.brand, material: i.material, color: i.color, hex: i.colorHex ?? '#888888' })),
  ].sort((a, b) => a.brand.localeCompare(b.brand) || a.material.localeCompare(b.material) || a.color.localeCompare(b.color))
  for (const e of extra) put(cat, e.brand, e.material, { name: e.color, hex: e.hex, custom: true })
  return cat
}

export function presetBrandCount() {
  return presets.size
}
