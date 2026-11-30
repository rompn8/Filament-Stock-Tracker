// Identifies a filament from a photo of its label: barcodes + printed text (read on the phone by ML Kit).
//
// Order of evidence (first hit wins):
//   1. a barcode or printed code the team has taught the app before
//   2. a retail barcode (EAN) known for a catalogue colour
//   3. Bambu Lab's printed SKU, e.g. "SKU: A00-B9-1.75-1000-SPL" (same colour code as the RFID tag)
//   4. Bambu Lab's 5-digit Filament Code, e.g. 10601
//   5. a brand article number, e.g. Siddament "7.004" or a "C28" barcode
//   6. otherwise: brand + product-line + colour words found in the text (needs confirming)

import { BAMBU, type Catalog, type CatColor, type CatType } from '../catalog'

export interface LabelRead {
  barcodes: { format: string; value: string }[]
  text: string
}

export interface LabelMatch {
  brand: string
  material: string
  type: CatType
  color: CatColor
  /** exact = a code identified it; likely/guess = matched from words */
  confidence: 'exact' | 'likely' | 'guess'
  via: string
}

export interface LearnedLabel {
  brand: string
  full: string
  color: string
}

type Entry = { brand: string; material: string; type: CatType; color: CatColor }

const up = (s: string) => s.toUpperCase().replace(/GREY/g, 'GRAY')
const words = (s: string) => up(s).replace(/[^A-Z0-9+]+/g, ' ').trim().split(/\s+/).filter(Boolean)

function entries(cat: Catalog): Entry[] {
  const out: Entry[] = []
  for (const [brand, mats] of cat) for (const [material, types] of mats) for (const type of types) for (const color of type.colors) out.push({ brand, material, type, color })
  return out
}

/** Codes from this label that the team can teach the app (barcodes, printed product codes). Web links are skipped. */
export function learnKeys(read: LabelRead): string[] {
  const keys = read.barcodes.map((b) => b.value.trim()).filter((v) => v && v.length <= 60 && !/^https?:/i.test(v)).map((v) => `bc:${v}`)
  for (const code of articleCandidates(read.text)) keys.push(`code:${code}`)
  return [...new Set(keys)]
}

/** Firestore-safe document id for a learn key. */
export const learnDocId = (key: string) => 'label_' + key.replace(/[^A-Za-z0-9_.-]/g, '_').slice(0, 120)

/** Bambu SKU "A00-B9-1.75-1000-SPL" → "A00-B9". OCR often reads 0 as O, so digits are repaired. */
export function bambuSkuVariant(text: string): { variant: string; refill: boolean } | null {
  const m = up(text).replace(/\s+/g, '').match(/([A-Z][0-9O]{2})-([A-Z][0-9O]{1,2})-1\.?75-\d{3,4}-?([A-Z]{2,4})?/)
  if (!m) return null
  const fix = (s: string) => s[0] + s.slice(1).replace(/O/g, '0')
  return { variant: `${fix(m[1])}-${fix(m[2])}`, refill: /REF|RFL/.test(m[3] ?? '') }
}

/** Brand article numbers printed on labels: Siddament "7.004" / "12.078", or short codes like "C28" after "SKU". */
function articleCandidates(text: string): string[] {
  const t = up(text)
  const out = [...t.matchAll(/(?<![\d.])(\d{1,2}\.\d{3})(?![\d.])/g)].map((m) => m[1])
  for (const m of t.matchAll(/SKU[:\s]*([A-Z]\d{1,3})\b/g)) out.push(m[1])
  return out.filter((c) => !/^1\.75\d$/.test(c))
}

export function identifyLabel(cat: Catalog, read: LabelRead, learned: Record<string, LearnedLabel>): LabelMatch[] {
  const all = entries(cat)
  const find = (brand: string, full: string, color: string) =>
    all.find((e) => e.brand.toLowerCase() === brand.toLowerCase() && e.type.full.toLowerCase() === full.toLowerCase() && e.color.name.toLowerCase() === color.toLowerCase())
  const exact = (e: Entry | undefined, via: string): LabelMatch[] => (e ? [{ ...e, confidence: 'exact', via }] : [])

  // 1. Taught by the team
  for (const key of learnKeys(read)) {
    const l = learned[learnDocId(key)]
    const e = l && find(l.brand, l.full, l.color)
    if (e) return exact(e, 'your earlier choice for this label')
  }

  // 2. Retail barcode
  for (const b of read.barcodes) {
    const e = all.find((x) => x.color.eans?.includes(b.value.trim()))
    if (e) return exact(e, `barcode ${b.value}`)
  }

  // 3. Bambu SKU (colour code shared with the RFID tag; prefer the line its material id names)
  const sku = bambuSkuVariant(read.text)
  if (sku) {
    const hits = all.filter((x) => x.brand === BAMBU && x.color.variants?.includes(sku.variant))
    const lineId = 'GF' + sku.variant.split('-')[0]
    const best = hits.find((x) => x.color.materialId === lineId && !x.color.retired) ?? hits.find((x) => x.color.materialId === lineId) ?? hits[0]
    if (best) return exact(best, `Bambu SKU ${sku.variant}`)
  }

  // 4. Bambu 5-digit filament code
  const t = up(read.text)
  for (const m of t.matchAll(/(?<![\d.])(\d{5})(?![\d.])/g)) {
    const e = all.find((x) => x.brand === BAMBU && x.color.code === m[1] && !x.color.retired)
    if (e) return exact(e, `Bambu filament code ${m[1]}`)
  }

  // 5. Article numbers (printed or in a barcode)
  const brandInText = [...cat.keys()].filter((b) => t.includes(up(b)) || (b === BAMBU && /BAMBU/.test(t)))
  for (const code of [...articleCandidates(read.text), ...read.barcodes.map((b) => b.value.trim())]) {
    const hits = all.filter((x) => x.color.article?.toUpperCase() === code.toUpperCase())
    const e = hits.find((x) => brandInText.includes(x.brand)) ?? (hits.length === 1 ? hits[0] : undefined)
    if (e) return exact(e, `product code ${code}`)
  }

  // 6. Words on the label
  const tw = new Set(words(read.text))
  const has = (w: string) => tw.has(w) || (w.length > 3 && t.includes(w))
  const brands = brandInText.length ? brandInText : [...cat.keys()]
  const scored: { e: Entry; score: number }[] = []
  for (const e of all) {
    if (!brands.includes(e.brand)) continue
    const lineWords = words(e.type.full).filter((w) => !words(e.brand).includes(w))
    const lineHit = lineWords.filter(has).length
    if (!lineHit) continue
    const colorWords = words(e.color.name)
    const colorHit = colorWords.filter(has).length
    if (!colorHit) continue
    const score = lineHit * 2 - (lineWords.length - lineHit) * 4 + colorHit * 3 - (colorWords.length - colorHit) * 3 + (brandInText.includes(e.brand) ? 2 : 0)
    if (score > 0) scored.push({ e, score })
  }
  scored.sort((a, b) => b.score - a.score || a.e.color.name.length - b.e.color.name.length)
  return scored.slice(0, 5).map((s, i) => ({
    ...s.e,
    confidence: i === 0 && (scored.length === 1 || s.score > scored[1].score) ? 'likely' : 'guess',
    via: 'words on the label',
  }))
}
