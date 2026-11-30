// Label identification from what ML Kit would read off the user's real labels.
import { buildCatalog } from '../src/catalog/index.ts'
import { identifyLabel, learnDocId, learnKeys, type LabelRead } from '../src/native/labelMatch.ts'

const cat = buildCatalog([], [])
const cases: [string, LabelRead, string][] = [
  ['Bambu PLA Basic Blue box – barcode', { barcodes: [{ format: 'CODE_128', value: '6975337032533' }], text: 'Bambu Lab PLA Basic With Spool Blue 10601 SKU: A00-B9-1.75-1000-SPL' }, 'Bambu Lab|PLA Basic|Blue'],
  ['Bambu PLA Basic Blue box – text only', { barcodes: [], text: 'Bambu\nLab\nPLA\nBasic\n直径 (Diameter) 1.75 ± 0.03 mm\n耗材编码 (Filament Code) 10601\nWith Spool\nBlue\nSKU: AOO-B9-1.75-1000-SPL' }, 'Bambu Lab|PLA Basic|Blue'],
  ['Bambu PETG Translucent Clear – barcode', { barcodes: [{ format: 'CODE_128', value: '6975337038016' }], text: '' }, 'Bambu Lab|PETG Translucent|Clear'],
  ['Bambu PETG Translucent Clear – code only', { barcodes: [], text: 'PETG Translucent 1.75 ± 0.03 mm 230 - 260°C 1 kg 32101 65°C, 8 H With Spool Clear' }, 'Bambu Lab|PETG Translucent|Clear'],
  ['Siddament PETG White – text (ambiguous: offers plain PETG whites)', { barcodes: [], text: 'SIDDAMENT\nPETG White\nPRINT : 210-240°C\nBED : 0-70°C\nLOT:16260710CC13\n7.003\n1.75mm 1KG\nMADE IN CHINA' }, 'Siddament|PETG|*White'],
  ['Siddament PETG GF Grey – text', { barcodes: [], text: 'SIDDAMENT PETG GF GREY PRINT : 230-260°C BED : 60-80°C LOT: 250707EA 4.013 1.75mm 1KG' }, 'Siddament|PETG GF|Grey'],
  ['Siddament PLA Silk Dual Blue/Silver', { barcodes: [{ format: 'CODE_128', value: 'C28' }], text: 'SIDDAMENT 1.75MM PLA SILK DUAL COLOR FILAMENT 1.0KG Blue / Silver SKU: C28 PRINT : 200-220°C' }, 'Siddament|*|Silk Dual Blue/Silver'],
  ['Siddament PETG Grey by article 7.004', { barcodes: [], text: 'SIDDAMENT PETG Grey 7.004' }, 'Siddament|PETG|Grey'],
]
let pass = 0
for (const [name, read, want] of cases) {
  const m = identifyLabel(cat, read, {})
  const top = m[0]
  const got = top ? `${top.brand}|${top.type.full}|${top.color.name}` : 'nothing'
  const [wb, wl, wc] = want.split('|')
  const ok = top && top.brand === wb && (wl === '*' || top.type.full === wl) && (wc.startsWith('*') ? top.color.name.toLowerCase().endsWith(wc.slice(1).toLowerCase()) : top.color.name.toLowerCase().replace(/grey/g, 'gray') === wc.toLowerCase().replace(/grey/g, 'gray'))
  if (ok) pass++
  console.log(`${ok ? '✔' : '✘'} ${name} → ${got} (${top?.confidence ?? '-'}, ${top?.via ?? ''})${ok ? '' : '   wanted ' + want}${m.length > 1 ? '\n     also: ' + m.slice(1).map((x) => x.type.full + ' / ' + x.color.name).join('; ') : ''}`)
}
// Learning: teach the PETG GF Grey label, then the same label is recognised from its code.
const read: LabelRead = { barcodes: [], text: 'SIDDAMENT PETG GF GREY 4.013' }
const keys = learnKeys(read)
const learned = Object.fromEntries(keys.map((k) => [learnDocId(k), { brand: 'Siddament', full: 'PETG GF', color: 'Grey' }]))
const again = identifyLabel(cat, { barcodes: [], text: 'smudged label 4.013' }, learned)[0]
console.log(`${again?.via === 'your earlier choice for this label' ? '✔' : '✘'} learned keys ${keys.join(', ')} → a smudged "4.013" label is recognised: ${again?.type.full} / ${again?.color.name}`)
console.log(`${pass}/${cases.length} label cases`)
