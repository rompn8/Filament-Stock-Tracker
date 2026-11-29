import { useMemo, useState } from 'react'
import readXlsxFile from 'read-excel-file/browser'
import { importStock, itemId, useCustomCatalog, type ImportRow } from '../data'
import { BAMBU, buildCatalog, type CatType } from '../catalog'
import { guessLine, matchRows, parseInventory, type MatchedRow, type ParsedSheet } from '../importSheet'
import { PEPPERCASE_EXTRAS, PEPPERCASE_RANGE } from '../peppercase'
import type { Item } from '../types'
import { Sheet, Swatch } from '../components'

interface Row extends MatchedRow {
  track: boolean
}

interface Extra {
  brand: string
  material: string
  color: string
  hex: string
  min: number
  qty: number
  include: boolean
}

export function ImportSheet({ items, teamId, who, onClose }: { items: Item[]; teamId: string; who: string; onClose: () => void }) {
  const custom = useCustomCatalog(teamId)
  const catalog = useMemo(() => buildCatalog(custom, items), [custom, items])
  const bambuLines: CatType[] = [...(catalog.get(BAMBU)?.values() ?? [])].flat()

  const [parsed, setParsed] = useState<ParsedSheet | null>(null)
  const [line, setLine] = useState('PLA Basic')
  const [rows, setRows] = useState<Row[]>([])
  const [min, setMin] = useState(2)
  const [extras, setExtras] = useState<Extra[]>([])
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState<string | null>(null)

  const current = (brand: string, material: string, color: string) => items.find((i) => i.id === itemId('business', brand, material, color))

  async function onFile(file: File) {
    setError(null)
    try {
      const sheets = await readXlsxFile(file)
      const p = parseInventory(sheets as never)
      if (!p) {
        setError('Couldn’t find a table with a “Colour” column and a “Current Stock” column in that file.')
        return
      }
      const l = guessLine(catalog, p.title)
      setParsed(p)
      setLine(l)
      // Colours in the Peppercase range get the minimum; others keep their stock but aren't tracked.
      const norm = (x: string) => x.toLowerCase().replace(/grey/g, 'gray').replace(/[^a-z0-9]/g, '')
      const range = new Set(PEPPERCASE_RANGE.map(norm))
      const inRange = (r: MatchedRow) => range.has(norm(r.name)) || range.has(norm(r.color))
      setRows(matchRows(catalog, BAMBU, l, p.rows).map((r) => ({ ...r, track: inRange(r) })))
      setExtras(
        PEPPERCASE_EXTRAS.map((e) => {
          const have = current(e.brand, e.material, e.color)
          return { ...e, qty: have?.qty ?? 0, include: true }
        }),
      )
    } catch (e) {
      setError(`Couldn’t read that file: ${(e as Error).message}`)
    }
  }

  function changeLine(l: string) {
    setLine(l)
    if (parsed) setRows((old) => matchRows(catalog, BAMBU, l, parsed.rows).map((r, i) => ({ ...r, track: old[i]?.track ?? true })))
  }

  const importRows: ImportRow[] = [
    ...rows.map((r) => ({
      pool: 'business' as const,
      brand: BAMBU,
      material: line,
      color: r.color,
      colorHex: r.colorHex,
      qty: r.qty,
      minQty: r.track ? min : null,
      onOrder: r.order,
    })),
    ...extras
      .filter((e) => e.include)
      .map((e) => ({ pool: 'business' as const, brand: e.brand, material: e.material, color: e.color, colorHex: e.hex, qty: e.qty, minQty: e.min, onOrder: current(e.brand, e.material, e.color)?.onOrder ?? 0 })),
  ]
  const changes = importRows.filter((r) => {
    const c = current(r.brand, r.material, r.color)
    return !c || c.qty !== r.qty || (c.minQty ?? null) !== r.minQty || (c.onOrder ?? 0) !== r.onOrder
  }).length

  async function apply() {
    setBusy(true)
    try {
      await importStock(teamId, who, importRows, items)
      const below = importRows.filter((r) => r.minQty && r.qty + r.onOrder < r.minQty).length
      setDone(`Imported ${importRows.length} colours (${importRows.reduce((n, r) => n + r.qty, 0)} spools). ${below} below minimum – see the Order tab.`)
    } catch (e) {
      setError(`Import failed: ${(e as Error).message}`)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Sheet title="Import spreadsheet" onClose={onClose} tall closeLabel={done ? 'Done' : 'Cancel'}>
      {done ? (
        <div className="empty">
          <p>✓ {done}</p>
          <button className="btn primary" onClick={onClose}>Done</button>
        </div>
      ) : !parsed ? (
        <div className="form">
          <p className="muted">
            Choose your inventory spreadsheet (.xlsx). It needs a <b>Colour</b> column and a <b>Current Stock</b> column; <b>Order Quantity</b> and{' '}
            <b>Wishlist</b> columns are used too. You’ll see every change before anything is saved.
          </p>
          <label className="btn primary file-btn">
            Choose spreadsheet…
            <input type="file" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" onChange={(e) => e.target.files?.[0] && void onFile(e.target.files[0])} />
          </label>
          {error && <p className="error">{error}</p>}
        </div>
      ) : (
        <div className="form">
          <p className="muted small">
            From “{parsed.sheet}” – {rows.length} colours, {rows.reduce((n, r) => n + r.qty, 0)} spools. Stock is <b>set</b> to these numbers (not
            added on top) in Peppercase stock; History records the difference.
          </p>
          <label>
            These are Bambu Lab
            <select value={line} onChange={(e) => changeLine(e.target.value)}>
              {bambuLines.map((l) => <option key={l.full} value={l.full}>{l.full}</option>)}
            </select>
          </label>
          <div className="mini-row card mini-card">
            <div className="grow">
              <div>Minimum for ticked colours</div>
              <div className="muted small">Ticked = your {PEPPERCASE_RANGE.length}-colour Peppercase range</div>
            </div>
            <div className="stepper">
              <button aria-label="Lower minimum" disabled={min <= 1} onClick={() => setMin((m) => m - 1)}>−</button>
              <span className="qty">{min}</span>
              <button aria-label="Raise minimum" onClick={() => setMin((m) => m + 1)}>+</button>
            </div>
          </div>

          <ul className="order-list import-list">
            {rows.map((r, i) => {
              const now = current(BAMBU, line, r.color)
              return (
                <li key={r.name}>
                  <input
                    type="checkbox"
                    aria-label={`Track ${r.color} with a minimum`}
                    checked={r.track}
                    onChange={(e) => setRows((rs) => rs.map((x, j) => (j === i ? { ...x, track: e.target.checked } : x)))}
                  />
                  <Swatch hex={r.colorHex} size={26} />
                  <div className="grow">
                    <div className="item-color">{r.color}</div>
                    <div className="muted small">
                      {r.name !== r.color && <>sheet: “{r.name}” · </>}
                      {!r.matched && <span className="error">not a {line} colour · </span>}
                      {r.order > 0 && <>{r.order} on order · </>}
                      {r.wish > 0 && <>wishlist {r.wish} · </>}
                      {r.track ? `min ${min}` : 'no minimum'}
                    </div>
                  </div>
                  <div className="import-qty">
                    {now && now.qty !== r.qty && <span className="muted small strike">{now.qty}</span>}
                    <b>{r.qty}</b>
                  </div>
                </li>
              )
            })}
          </ul>

          {extras.length > 0 && (
            <>
              <h3>Also set</h3>
              <ul className="order-list import-list">
                {extras.map((e, i) => (
                  <li key={e.color}>
                    <input type="checkbox" aria-label={`Include ${e.color}`} checked={e.include} onChange={(ev) => setExtras((xs) => xs.map((x, j) => (j === i ? { ...x, include: ev.target.checked } : x)))} />
                    <Swatch hex={e.hex} size={26} />
                    <div className="grow">
                      <div className="item-color">{e.color}</div>
                      <div className="muted small">{e.brand} {e.material} · min {e.min}</div>
                    </div>
                    <label className="import-qty-input">
                      <span className="muted small">in stock</span>
                      <input type="number" inputMode="numeric" min={0} value={e.qty} onChange={(ev) => setExtras((xs) => xs.map((x, j) => (j === i ? { ...x, qty: Math.max(0, parseInt(ev.target.value || '0', 10)) } : x)))} />
                    </label>
                  </li>
                ))}
              </ul>
            </>
          )}

          {error && <p className="error">{error}</p>}
          <button className="btn primary" disabled={busy || rows.some((r) => !r.matched)} onClick={() => void apply()}>
            {busy ? 'Importing…' : `Import ${importRows.length} colours (${changes} change${changes === 1 ? '' : 's'})`}
          </button>
          <button className="btn" onClick={() => setParsed(null)}>Choose a different file</button>
        </div>
      )}
    </Sheet>
  )
}

