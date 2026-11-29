// Decodes every tag dump in the Bambu Lab RFID library and checks the match against the folder it's filed under.
// Usage: npx tsx tests/tags.test.mts <path to Bambu-Lab-RFID-Library>
import { readFileSync } from 'node:fs'
import { globSync } from 'node:fs'
import { buildCatalog } from '../src/catalog/index.ts'
import { matchTag, parseBambuTag, isBambuTag } from '../src/native/bambuTag.ts'

const root = process.argv[2]
const cat = buildCatalog([], [])
const norm = (s: string) => s.toLowerCase().replace(/grey/g, 'gray').replace(/[^a-z0-9]/g, '')
const files = globSync(`${root}/*/*/*/*/*-dump.json`)
let ok = 0, wrongColour = 0, noMatch = 0, notBambu = 0
const conf: Record<string, number> = {}
const misses: string[] = []
const seen = new Set<string>()
for (const f of files) {
  const [, material, color] = f.slice(root.length).split('/').filter(Boolean)
  const key = material + '/' + color
  const blocks = JSON.parse(readFileSync(f, 'utf8')).blocks as Record<string, string>
  const tag = parseBambuTag(Object.fromEntries(Object.entries(blocks).map(([k, v]) => [Number(k), v.replace(/\?/g, '0')])))
  if (!isBambuTag(tag)) { notBambu++; continue }
  const m = matchTag(cat, tag)
  if (!m) { noMatch++; continue }
  conf[m.confidence] = (conf[m.confidence] ?? 0) + 1
  const sameColour = norm(m.color.name) === norm(color) || norm(m.color.name).includes(norm(color)) || norm(color).includes(norm(m.color.name))
  if (sameColour) ok++
  else {
    wrongColour++
    if (!seen.has(key)) { seen.add(key); misses.push(`${key}  →  ${m.type.full} / ${m.color.name} (${m.confidence}; tag ${tag.variantId} ${tag.materialId} ${tag.colorHex})`) }
  }
}
console.log(`dumps: ${files.length}  colour matched: ${ok}  different colour: ${wrongColour}  no match: ${noMatch}  not Bambu data: ${notBambu}`)
console.log('confidence:', conf)
console.log(misses.slice(0, 60).join('\n'))
const sample = parseBambuTag(Object.fromEntries(Object.entries(JSON.parse(readFileSync(files.find((f) => f.includes('PLA Basic/Jade White'))!, 'utf8')).blocks as Record<string, string>).map(([k, v]) => [Number(k), v])))
console.log('sample:', sample)
