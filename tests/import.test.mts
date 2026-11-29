// Parses the real Peppercase spreadsheet: npx tsx tests/import.test.mts <file.xlsx>
import readXlsxFile from 'read-excel-file/node'
import { buildCatalog } from '../src/catalog/index.ts'
import { guessLine, matchRows, parseInventory } from '../src/importSheet.ts'

const sheets = await readXlsxFile(process.argv[2])
const parsed = parseInventory(sheets as never)!
const cat = buildCatalog([], [])
const line = guessLine(cat, parsed.title)
const rows = matchRows(cat, 'Bambu Lab', line, parsed.rows)
console.log(`sheet "${parsed.sheet}" · title "${parsed.title}" → Bambu Lab ${line} · ${rows.length} colours`)
console.log('unmatched:', rows.filter((r) => !r.matched).map((r) => r.name))
console.log('renamed:', rows.filter((r) => r.name !== r.color).map((r) => `${r.name} → ${r.color}`).join(', '))
console.log('total stock', rows.reduce((n, r) => n + r.qty, 0), '· on order', rows.filter((r) => r.order).map((r) => `${r.color} ${r.order}`), '· wishlist', rows.filter((r) => r.wish).map((r) => `${r.color} ${r.wish}`))
console.log('not in range (0 stock, none ordered/wished):', rows.filter((r) => !r.qty && !r.order && !r.wish).map((r) => r.color))
