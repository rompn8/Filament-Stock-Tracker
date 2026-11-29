// Decodes the data blocks of a Bambu Lab spool RFID tag (MIFARE Classic 1K) and matches it to the catalogue.
// Tag layout: https://github.com/Bambu-Research-Group/RFID-Tag-Guide/blob/main/BambuLabRfid.md

import type { Catalog, CatColor, CatType } from '../catalog'
import { BAMBU } from '../catalog'

export interface BambuTag {
  uid: string
  /** e.g. "A00-W1" (block 1, bytes 0–7) */
  variantId: string
  /** e.g. "GFA00" (block 1, bytes 8–15) */
  materialId: string
  /** e.g. "PLA" (block 2) */
  filamentType: string
  /** e.g. "PLA Basic" (block 4) */
  detailedType: string
  /** #RRGGBB (block 5, bytes 0–3 are RGBA) */
  colorHex: string
  /** 0–255; clear filaments are stored as black with alpha 0 */
  colorAlpha: number
  /** second colour of dual-colour spools (block 16) */
  colorHex2?: string
  /** grams of filament (block 5, bytes 4–5) */
  weightGrams: number
  diameterMm: number
  /** Same on both tags of one spool — identifies the physical spool (block 9). */
  trayUid: string
  productionDate?: string
}

const hexToBytes = (hex: string) => {
  const clean = hex.replace(/[^0-9a-fA-F]/g, '')
  const out = new Uint8Array(clean.length / 2)
  for (let i = 0; i < out.length; i++) out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16)
  return out
}
const toHex = (b: Uint8Array) => [...b].map((x) => x.toString(16).padStart(2, '0')).join('').toUpperCase()
const ascii = (b: Uint8Array) => String.fromCharCode(...b).replace(/\0.*$/s, '').replace(/[^\x20-\x7e]/g, '').trim()
const u16 = (b: Uint8Array, i: number) => b[i] | (b[i + 1] << 8)
const f32 = (b: Uint8Array, i: number) => new DataView(b.buffer, b.byteOffset + i, 4).getFloat32(0, true)

/** `blocks` maps block number → 32 hex chars (16 bytes). Needs blocks 0,1,2,4,5,9 (12,16 optional). */
export function parseBambuTag(blocks: Record<number, string>): BambuTag {
  const b = (n: number) => hexToBytes(blocks[n] ?? '00'.repeat(16))
  const b1 = b(1), b5 = b(5), b16 = b(16)
  const tag: BambuTag = {
    uid: toHex(b(0).slice(0, 4)),
    variantId: ascii(b1.slice(0, 8)),
    materialId: ascii(b1.slice(8, 16)),
    filamentType: ascii(b(2)),
    detailedType: ascii(b(4)),
    colorHex: '#' + toHex(b5.slice(0, 3)),
    colorAlpha: b5[3],
    weightGrams: u16(b5, 4),
    diameterMm: Math.round(f32(b5, 8) * 100) / 100,
    trayUid: toHex(b(9)),
  }
  if (b16[0] === 2 && b16[1] === 0 && u16(b16, 2) === 2) tag.colorHex2 = '#' + toHex(b16.slice(4, 8).reverse().slice(0, 3))
  const date = ascii(b(12))
  if (/^\d{4}_\d{2}_\d{2}/.test(date)) {
    const [y, m, d] = date.split('_')
    tag.productionDate = `${y}-${m}-${d}`
  }
  return tag
}

/** Looks like real Bambu data rather than an empty/foreign tag. */
export function isBambuTag(t: BambuTag) {
  return /^GF[A-Z]\d{2}$/.test(t.materialId) || /^[A-Z]\d{2}-/.test(t.variantId)
}

export interface TagMatch {
  material: string
  type: CatType
  color: CatColor
  /** exact = colour code matched; close = same product line, nearest colour; guess = nearest colour only */
  confidence: 'exact' | 'close' | 'guess'
}

const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16))
function colorDistance(a: string, b: string) {
  const [r1, g1, b1] = rgb(a), [r2, g2, b2] = rgb(b)
  const rm = (r1 + r2) / 2 // "redmean" approximation of perceived difference
  return Math.sqrt((2 + rm / 256) * (r1 - r2) ** 2 + 4 * (g1 - g2) ** 2 + (2 + (255 - rm) / 256) * (b1 - b2) ** 2)
}

/** Finds the Bambu catalogue colour for a scanned tag. */
export function matchTag(cat: Catalog, tag: BambuTag): TagMatch | null {
  const mats = cat.get(BAMBU)
  if (!mats) return null
  type Cand = { material: string; type: CatType; color: CatColor }
  const all: Cand[] = []
  for (const [material, types] of mats) for (const type of types) for (const color of type.colors) all.push({ material, type, color })

  const clearTag = tag.colorAlpha < 0x80
  const looksClear = (c: CatColor) => /clear|transparent|translucent/i.test(c.name)
  const score = (x: Cand) =>
    colorDistance(x.color.hex, tag.colorHex) +
    (tag.colorHex2 && x.color.hex2 ? colorDistance(x.color.hex2, tag.colorHex2) : 0) +
    (clearTag !== looksClear(x.color) ? 400 : 0) +
    (x.color.retired ? 1 : 0) // prefer the current colour on a tie
  const best = (list: Cand[]) => [...list].sort((x, y) => score(x) - score(y))[0]
  const hasVariant = (x: Cand) => x.color.variants?.includes(tag.variantId)

  // 1. Colour code printed on the tag, same product line. Some codes are shared (A00-A0 → Orange and Pink),
  //    so the tag's colour picks between them.
  const exact = all.filter((x) => hasVariant(x) && (!x.color.materialId || x.color.materialId === tag.materialId))
  if (exact.length) return { ...best(exact), confidence: 'exact' }

  // 2. Same product line, nearest colour.
  const line = all.filter((x) => x.color.materialId === tag.materialId)
  if (line.length) {
    const b = best(line)
    return { ...b, confidence: score(b) < 20 ? 'exact' : 'close' }
  }

  // 3. Code known under a sibling line (e.g. clear PETG Basic is filed under PETG Translucent).
  const sibling = all.filter(hasVariant)
  if (sibling.length) return { ...best(sibling), confidence: 'close' }

  // 4. Unknown line: match the detailed type name, else nearest colour anywhere.
  const named = all.filter((x) => x.type.full.toLowerCase() === tag.detailedType.toLowerCase())
  if (named.length) return { ...best(named), confidence: 'close' }
  return all.length ? { ...best(all), confidence: 'guess' } : null
}
