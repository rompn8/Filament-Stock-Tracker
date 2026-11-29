// Reads an inventory spreadsheet (e.g. PEPPERCASE_PLA_Basic_Inventory.xlsx) into rows the app can import.
// Looks for a header row with a colour column and a stock column; order and wishlist columns are optional.

import { BAMBU, findType, type Catalog } from './catalog'

type Cell = string | number | boolean | Date | null
export interface SheetIn {
  sheet: string
  data: Cell[][]
}

export interface ParsedRow {
  name: string
  hex: string | null
  qty: number
  order: number
  wish: number
}

export interface ParsedSheet {
  sheet: string
  title: string
  rows: ParsedRow[]
}

const text = (c: Cell) => (c == null ? '' : String(c)).replace(/​/g, '').trim()
const num = (c: Cell) => {
  const n = typeof c === 'number' ? c : parseFloat(text(c))
  return Number.isFinite(n) && n > 0 ? Math.round(n) : 0
}

function headerIndex(row: Cell[], re: RegExp) {
  return row.findIndex((c) => re.test(text(c)))
}

/** Picks the sheet with the most colour rows (the "master" tab in the Peppercase file). */
export function parseInventory(sheets: SheetIn[]): ParsedSheet | null {
  let best: ParsedSheet | null = null
  for (const s of sheets) {
    for (let h = 0; h < Math.min(s.data.length, 30); h++) {
      const head = s.data[h] ?? []
      const colorCol = headerIndex(head, /(^|\s)colou?r( name)?$/i)
      const stockCol = headerIndex(head, /^(current )?stock$|^in stock$|^qty$|^quantity$|on hand$/i)
      if (colorCol < 0 || stockCol < 0) continue
      const orderCol = headerIndex(head, /order (qty|quantity)|^on order$|^ordered$/i)
      const wishCol = headerIndex(head, /^wish/i)
      const hexCol = headerIndex(head, /hex|swatch/i)
      const rows: ParsedRow[] = []
      for (const r of s.data.slice(h + 1)) {
        const name = text(r[colorCol])
        if (!name || /^total$/i.test(name)) break
        if (name.startsWith('=')) continue // formula without a cached value
        const hexMatch = hexCol >= 0 ? text(r[hexCol]).match(/#[0-9a-f]{6}/i) : null
        rows.push({
          name,
          hex: hexMatch ? hexMatch[0].toUpperCase() : null,
          qty: num(r[stockCol]),
          order: orderCol >= 0 && orderCol !== stockCol ? num(r[orderCol]) : 0,
          wish: wishCol >= 0 ? num(r[wishCol]) : 0,
        })
      }
      const title = s.data.slice(0, h).flat().map(text).find((t) => t.length > 3) ?? s.sheet
      if (rows.length && (!best || rows.length > best.rows.length)) best = { sheet: s.sheet, title, rows }
      break
    }
  }
  return best
}

/** Spreadsheet spellings → Bambu Lab names. */
const ALIASES: Record<string, string> = { 'bamboo green': 'Bambu Green' }
const norm = (s: string) => s.toLowerCase().replace(/grey/g, 'gray').replace(/[^a-z0-9]/g, '')

/** Guess the Bambu line from the sheet title ("PLA BASIC MASTER INVENTORY" → PLA Basic). */
export function guessLine(cat: Catalog, title: string): string {
  const lines = [...(cat.get(BAMBU)?.values() ?? [])].flat().map((t) => t.full)
  const t = norm(title)
  return lines.filter((l) => t.includes(norm(l))).sort((a, b) => b.length - a.length)[0] ?? 'PLA Basic'
}

export interface MatchedRow extends ParsedRow {
  color: string
  colorHex: string | null
  matched: boolean
}

export function matchRows(cat: Catalog, brand: string, line: string, rows: ParsedRow[]): MatchedRow[] {
  const colors = findType(cat, brand, line)?.type.colors ?? []
  return rows.map((r) => {
    const wanted = ALIASES[r.name.toLowerCase()] ?? r.name
    const c = colors.find((x) => norm(x.name) === norm(wanted))
    return { ...r, color: c?.name ?? r.name, colorHex: c?.hex ?? r.hex, matched: !!c }
  })
}
