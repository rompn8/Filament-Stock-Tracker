import data from './catalog.json'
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
  /** Older Bambu colour that is no longer in Bambu's current list (kept so old spools are still recognised) */
  retired?: boolean
  /** Retail barcode numbers (EAN) */
  eans?: string[]
  /** Brand's own product/article number, e.g. Siddament 7.004 */
  article?: string
  /** Brand's shop page for exactly this colour */
  url?: string
  /** Swatch colour is an estimate from the name */
  estimated?: boolean
  /** Added by your team rather than preloaded */
  custom?: boolean
}

/** A product line, e.g. label "Matte" / full "PLA Matte". `full` is what is stored on stock items. */
export interface CatType {
  label: string
  full: string
  colors: CatColor[]
  /** Brand's page for this product line */
  url?: string
  /** Brand shop search prefix (append the search words) */
  search?: string
}

/** brand → material → product lines, insertion-ordered (curated order first). */
export type Catalog = Map<string, Map<string, CatType[]>>

export interface CustomEntry {
  id: string
  brand: string
  /** Material group, e.g. PLA. Missing on entries saved before menus had materials. */
  family?: string
  material: string
  color: string
  hex: string
}

interface Row {
  b: string
  m: string
  t: string
  n: string
  lu?: string
  sq?: string
  colors: { c: string; h: string; h2?: string; code?: string; v?: string[]; id?: string; est?: number; old?: number; u?: string; e?: string[]; a?: string }[]
}

const k = (s: string) => s.trim().toLowerCase()

/** Best guess of the material group from a product name, for entries that don't say. */
export function guessMaterial(name: string): string {
  const n = name.toUpperCase()
  if (/PETG/.test(n)) return 'PETG'
  if (/PCTG/.test(n)) return 'PCTG'
  if (/PLA/.test(n)) return 'PLA'
  if (/ASA/.test(n)) return 'ASA'
  if (/ABS/.test(n)) return 'ABS'
  if (/TPU|TPE|FLEX|\b\d{2}A\b/.test(n)) return 'TPU'
  if (/\bPC\b|POLYCARB/.test(n)) return 'PC'
  if (/NYLON|\bPA\d*\b|COPA|PAHT/.test(n)) return 'Nylon'
  if (/PVA|BVOH|SUPPORT|HIPS/.test(n)) return 'Support'
  return 'Other'
}

/** Submenu label for a product line: "Matte PLA" under PLA → "Matte"; "PLA" → "Standard"; keeps "PLA+", "PLA-CF". */
export function shortType(full: string, material: string): string {
  if (k(full) === k(material)) return 'Standard'
  const m = material.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')
  const rest = full.replace(new RegExp(`(^|[\\s-])${m}($|[\\s-])`, 'i'), ' ').replace(/\s+/g, ' ').replace(/^[\s-]+|[\s-]+$/g, '')
  if (!rest) return 'Standard'
  if (rest === full.trim() || rest.length <= 2 || ['CF', 'GF', 'HS', 'LW', 'ST', 'FR', '+', 'PRO'].includes(rest.toUpperCase())) return full
  return rest
}

/** Full product name for a new line typed by the user: "85A" under TPU → "TPU 85A". */
export function fullTypeName(label: string, material: string) {
  if (k(label) === 'standard') return material
  return k(label).includes(k(material)) ? label.trim() : `${material} ${label.trim()}`
}

export function findType(cat: Catalog, brand: string, full: string): { brand: string; material: string; type: CatType } | null {
  for (const [b, mats] of cat) {
    if (k(b) !== k(brand)) continue
    for (const [m, types] of mats) {
      const type = types.find((t) => k(t.full) === k(full))
      if (type) return { brand: b, material: m, type }
    }
  }
  return null
}

function put(cat: Catalog, brand: string, material: string, label: string, full: string, color: CatColor, links: Pick<CatType, 'url' | 'search'> = {}) {
  const existing = findType(cat, brand, full)
  if (existing) {
    if (!existing.type.colors.some((c) => k(c.name) === k(color.name))) existing.type.colors.push(color)
    return
  }
  const bk = [...cat.keys()].find((b) => k(b) === k(brand)) ?? brand.trim()
  if (!cat.has(bk)) cat.set(bk, new Map())
  const mats = cat.get(bk)!
  const mk = [...mats.keys()].find((m) => k(m) === k(material)) ?? material.trim()
  if (!mats.has(mk)) mats.set(mk, [])
  mats.get(mk)!.push({ label, full: full.trim(), colors: [color], ...links })
}

const presets: Catalog = (() => {
  const cat: Catalog = new Map()
  for (const r of data as Row[])
    for (const c of r.colors)
      put(
        cat, r.b, r.m, r.t, r.n,
        { name: c.c, hex: c.h, hex2: c.h2, code: c.code, variants: c.v, materialId: c.id, estimated: !!c.est, retired: !!c.old, url: c.u, eans: c.e, article: c.a },
        { url: r.lu, search: r.sq },
      )
  return cat
})()

const clone = (cat: Catalog): Catalog =>
  new Map([...cat].map(([b, mats]) => [b, new Map([...mats].map(([m, types]) => [m, types.map((t) => ({ ...t, colors: [...t.colors] }))]))]))

/** Presets + the team's own additions + anything already in stock (so nothing is ever missing from the menus). */
export function buildCatalog(custom: CustomEntry[], items: Item[]): Catalog {
  const cat = clone(presets)
  const extra = [
    ...custom.map((e) => ({ brand: e.brand, family: e.family, full: e.material, color: e.color, hex: e.hex })),
    ...items.map((i) => ({ brand: i.brand, family: undefined, full: i.material, color: i.color, hex: i.colorHex ?? '#888888' })),
  ].sort((a, b) => a.brand.localeCompare(b.brand) || a.full.localeCompare(b.full) || a.color.localeCompare(b.color))
  for (const e of extra) {
    const known = findType(cat, e.brand, e.full)
    const material = known?.material ?? e.family ?? guessMaterial(e.full)
    const label = known?.type.label ?? shortType(e.full, material)
    put(cat, e.brand, material, label, e.full, { name: e.color, hex: e.hex, custom: true })
  }
  return cat
}

export function typeCount(mats: Map<string, CatType[]>) {
  let n = 0
  for (const t of mats.values()) n += t.length
  return n
}

/** Bambu product code for a stocked filament, if it has one (lets the stock search find "10100"). */
export function codeFor(brand: string, full: string, color: string): string | undefined {
  return findType(presets, brand, full)?.type.colors.find((c) => k(c.name) === k(color))?.code
}

/**
 * Where "Shop" goes for a filament: the brand's page for that exact colour, else a search of the brand's shop for it,
 * else the product line's page, else a web search.
 */
export function shopUrl(brand: string, full: string, color: string): string {
  const t = findType(presets, brand, full)?.type
  const c = t?.colors.find((x) => k(x.name) === k(color))
  if (c?.url) return c.url
  if (t?.search) return t.search + encodeURIComponent(`${full} ${color}`)
  if (t?.url) return t.url
  const brandType = [...(presets.get([...presets.keys()].find((b) => k(b) === k(brand)) ?? '')?.values() ?? [])].flat()[0]
  if (brandType?.search) return brandType.search + encodeURIComponent(`${full} ${color}`)
  return 'https://www.google.com/search?q=' + encodeURIComponent(`${brand} ${full} ${color} filament`)
}
