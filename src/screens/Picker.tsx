import { useMemo, useState, type FormEvent } from 'react'
import { addCatalogEntry, addStock, adjustQty, itemId, useCustomCatalog } from '../data'
import { BAMBU, buildCatalog, findType, fullTypeName, typeCount, type Catalog, type CatColor, type CatType } from '../catalog'
import { POOL_LABEL, type Item, type Pool } from '../types'
import { Chevron, Sheet, Swatch } from '../components'

type Step = 'brand' | 'material' | 'type' | 'color' | 'confirm' | 'newBrand' | 'newMaterial' | 'newType' | 'newColor'

interface Props {
  items: Item[]
  teamId: string
  who: string
  defaultPool: Pool
  onClose: () => void
  onDone: (message: string) => void
  /** Pre-filled search on the first screen (from the stock list). */
  initialSearch?: string
  /** Called with the filament chosen when stock is added or removed (e.g. to remember a scanned label). */
  onChosen?: (brand: string, full: string, color: CatColor) => void
}

const RECENT_KEY = 'pf.recentLines'
interface Recent { brand: string; full: string }
function loadRecents(): Recent[] {
  try {
    return (JSON.parse(localStorage.getItem(RECENT_KEY) ?? '[]') as Recent[]).filter((r) => r && r.brand && r.full)
  } catch {
    return []
  }
}
function saveRecent(r: Recent) {
  try {
    const list = [r, ...loadRecents().filter((x) => x.brand !== r.brand || x.full !== r.full)].slice(0, 6)
    localStorage.setItem(RECENT_KEY, JSON.stringify(list))
  } catch {
    /* private mode – recents are just a convenience */
  }
}

const norm = (s: string) => s.trim().toLowerCase()

export function PickerSheet({ items, teamId, who, defaultPool, onClose, onDone, initialSearch = '', onChosen }: Props) {
  const custom = useCustomCatalog(teamId)
  const catalog = useMemo(() => buildCatalog(custom, items), [custom, items])
  const [history, setHistory] = useState<Step[]>(['brand'])
  const step = history[history.length - 1]
  const go = (...s: Step[]) => setHistory((h) => [...h, ...s])
  const back = () => setHistory((h) => (h.length > 1 ? h.slice(0, -1) : h))

  const [brand, setBrand] = useState('')
  const [material, setMaterial] = useState('')
  const [line, setLine] = useState<CatType | null>(null) // chosen product line
  const [newLineName, setNewLineName] = useState('') // full name while creating a new line
  const [color, setColor] = useState<CatColor | null>(null)
  const [search, setSearch] = useState(initialSearch)
  const [pool, setPool] = useState<Pool>(defaultPool)
  const [qty, setQty] = useState(1)

  const full = line?.full ?? newLineName
  // Always read the line from the live catalogue so colours added a moment ago (here or on another phone) show up.
  const liveLine = (full && findType(catalog, brand, full)?.type) || line
  const materials = catalog.get(brand) ?? new Map<string, CatType[]>()
  const types = materials.get(material) ?? []

  const stockOf = (b: string, t: string, c: string, p: Pool) => items.find((i) => i.id === itemId(p, b, t, c))
  const inStock = (b: string, t: string, c: string) => (stockOf(b, t, c, 'business')?.qty ?? 0) + (stockOf(b, t, c, 'personal')?.qty ?? 0)

  function pickBrand(b: string) {
    setBrand(b)
    setSearch('')
    go('material')
  }
  function pickMaterial(m: string) {
    setMaterial(m)
    setSearch('')
    const list = materials.get(m) ?? []
    // Only one line (e.g. Bambu PPS → PPS-CF): skip straight to colours.
    if (list.length === 1) {
      setLine(list[0])
      go('color')
    } else go('type')
  }
  function pickLine(b: string, m: string, t: CatType) {
    setBrand(b)
    setMaterial(m)
    setLine(t)
    setSearch('')
    go('color')
  }
  function pickColor(b: string, t: string, c: CatColor) {
    setColor(c)
    setQty(1)
    // Default to the stock that already holds this filament, if only one does.
    const biz = stockOf(b, t, c.name, 'business')
    const per = stockOf(b, t, c.name, 'personal')
    if (per && !biz) setPool('personal')
    else if (biz && !per) setPool('business')
    go('confirm')
  }
  function jumpTo(b: string, t: string, c?: CatColor) {
    const found = findType(catalog, b, t)
    if (!found) return
    setBrand(found.brand)
    setMaterial(found.material)
    setLine(found.type)
    setSearch('')
    if (c) pickColor(found.brand, found.type.full, c)
    else go('color')
  }

  const title =
    step === 'brand' ? 'Choose brand'
    : step === 'material' ? brand
    : step === 'type' ? `${brand} ${material}`
    : step === 'color' ? `${brand} ${full}`
    : step === 'confirm' ? 'Add or remove'
    : step === 'newBrand' ? 'New brand'
    : step === 'newMaterial' ? `New ${brand} material`
    : step === 'newType' ? `New ${material} type`
    : `New ${full} colour`

  return (
    <Sheet title={title} onClose={onClose} onBack={history.length > 1 ? back : undefined} tall closeLabel="Cancel">
      {step === 'brand' && (
        <BrandStep catalog={catalog} search={search} setSearch={setSearch} onBrand={pickBrand} onLine={(b, t) => jumpTo(b, t)} onColor={(b, t, c) => jumpTo(b, t, c)} onNew={() => go('newBrand')} inStock={inStock} />
      )}

      {step === 'material' && (
        <ul className="pick-list">
          {[...materials].map(([m, list]) => (
            <li key={m}>
              <button onClick={() => pickMaterial(m)}>
                <span className="grow">
                  <span className="pick-title">{m}</span>
                  <span className="muted small clamp">{list.map((t) => t.label).join(' · ')}</span>
                </span>
                <span className="muted small">{list.length}</span>
                <Chevron />
              </button>
            </li>
          ))}
          <li><button className="new" onClick={() => go('newMaterial')}>＋ New {brand} material</button></li>
        </ul>
      )}

      {step === 'type' && (
        <>
          <SearchBox value={search} onChange={setSearch} placeholder={`Search ${material} types`} show={types.length > 10} />
          <ul className="pick-list">
            {types
              .filter((t) => norm(t.label + ' ' + t.full).includes(norm(search)))
              .map((t) => (
                <li key={t.full}>
                  <button onClick={() => pickLine(brand, material, t)}>
                    <span className="grow">
                      <span className="pick-title">{t.label}</span>
                      <span className="strip" aria-hidden>
                        {t.colors.slice(0, 10).map((c) => <Swatch key={c.name} hex={c.hex} hex2={c.hex2} size={14} />)}
                      </span>
                    </span>
                    <span className="muted small">{t.colors.length}</span>
                    <Chevron />
                  </button>
                </li>
              ))}
            <li><button className="new" onClick={() => go('newType')}>＋ New {material} type</button></li>
          </ul>
        </>
      )}

      {step === 'color' && (
        <>
          <SearchBox value={search} onChange={setSearch} placeholder="Search colours" show={(liveLine?.colors.length ?? 0) > 12} />
          <div className="color-grid">
            {(liveLine?.colors ?? [])
              .filter((c) => norm(c.name).includes(norm(search)) || (c.code ?? '').includes(search.trim()))
              .map((c) => {
                const n = inStock(brand, full, c.name)
                return (
                  <button key={c.name} className="color-tile" onClick={() => pickColor(brand, full, c)}>
                    <Swatch hex={c.hex} hex2={c.hex2} size={44} />
                    <span className="tile-name">{c.name}</span>
                    {c.code && <span className="muted tiny">{c.code}</span>}
                    {c.retired && <span className="retired">older colour</span>}
                    {n > 0 && <span className="badge">{n} in stock</span>}
                  </button>
                )
              })}
            <button className="color-tile new" onClick={() => go('newColor')}>
              <span className="swatch plus" aria-hidden>＋</span>
              <span className="tile-name">New colour</span>
            </button>
          </div>
          {liveLine?.colors.some((c) => c.estimated) && <p className="muted tiny center">Swatches are approximate.</p>}
        </>
      )}

      {step === 'confirm' && color && (
        <Confirm
          brand={brand}
          full={full}
          color={color}
          pool={pool}
          setPool={setPool}
          qty={qty}
          setQty={setQty}
          business={stockOf(brand, full, color.name, 'business')}
          personal={stockOf(brand, full, color.name, 'personal')}
          onAdd={() => {
            const current = stockOf(brand, full, color.name, pool)
            addStock(teamId, who, { pool, brand, material: full, color: color.name, colorHex: color.hex, qty, minQty: null }, !current)
            saveRecent({ brand, full })
            onChosen?.(brand, full, color)
            onDone(`Added ${qty} × ${color.name} (${full}) to ${POOL_LABEL[pool]}`)
          }}
          onRemove={() => {
            const current = stockOf(brand, full, color.name, pool)
            if (!current) return
            const alert = adjustQty(teamId, who, current, -qty)
            saveRecent({ brand, full })
            onChosen?.(brand, full, color)
            onDone(`Removed ${Math.min(qty, current.qty)} × ${color.name} (${full}) from ${POOL_LABEL[pool]}${alert ? `. ${alert}` : ''}`)
          }}
        />
      )}

      {step === 'newBrand' && (
        <NameForm
          label="Brand name"
          placeholder="e.g. Aurarum"
          initial={search}
          taken={(v) => [...catalog.keys()].some((b) => norm(b) === norm(v))}
          onSave={(v) => {
            setBrand(v.trim())
            go('newMaterial')
          }}
        />
      )}
      {step === 'newMaterial' && (
        <NameForm
          label="Material"
          placeholder="e.g. PLA, PETG, TPU, Nylon"
          suggestions={['PLA', 'PETG', 'ABS', 'ASA', 'TPU', 'PC', 'PCTG', 'Nylon', 'Support'].filter((m) => !materials.has(m))}
          taken={(v) => [...materials.keys()].some((m) => norm(m) === norm(v))}
          onSave={(v) => {
            setMaterial(v.trim())
            go('newType')
          }}
        />
      )}
      {step === 'newType' && (
        <NameForm
          label={`${material} type`}
          placeholder="e.g. Matte, Silk, PLA+, 95A, Standard"
          hint={(v) => (v.trim() ? `Saved as “${fullTypeName(v, material)}”` : '')}
          taken={(v) => types.some((t) => norm(t.label) === norm(v) || norm(t.full) === norm(fullTypeName(v, material)))}
          onSave={(v) => {
            setLine(null)
            setNewLineName(fullTypeName(v, material))
            go('newColor')
          }}
        />
      )}
      {step === 'newColor' && (
        <NewColorForm
          taken={(v) => (liveLine?.colors ?? []).some((c) => norm(c.name) === norm(v))}
          onSave={(name, hex) => {
            addCatalogEntry(teamId, who, { brand, family: material, material: full, color: name.trim(), hex })
            // Back from the confirm screen returns to this line's colours, not the "new" forms.
            setHistory((h) => [...h.filter((s) => !s.startsWith('new')), ...(h.includes('color') ? [] : ['color' as Step])])
            setLine((l) => l ?? { label: full, full, colors: [] })
            pickColor(brand, full, { name: name.trim(), hex, custom: true })
          }}
        />
      )}
    </Sheet>
  )
}

function SearchBox({ value, onChange, placeholder, show = true }: { value: string; onChange: (v: string) => void; placeholder: string; show?: boolean }) {
  if (!show) return null
  return <input className="search" type="search" placeholder={placeholder} value={value} onChange={(e) => onChange(e.target.value)} />
}

function BrandStep({
  catalog, search, setSearch, onBrand, onLine, onColor, onNew, inStock,
}: {
  catalog: Catalog
  search: string
  setSearch: (v: string) => void
  onBrand: (b: string) => void
  onLine: (b: string, full: string) => void
  onColor: (b: string, full: string, c: CatColor) => void
  onNew: () => void
  inStock: (b: string, t: string, c: string) => number
}) {
  const q = norm(search)
  const recents = loadRecents().filter((r) => findType(catalog, r.brand, r.full))
  const brands = [...catalog.keys()].filter((b) => norm(b).includes(q))
  // Typing a colour or line ("jade", "silk gold", "10100") finds it across every brand.
  const hits = useMemo(() => {
    if (q.length < 3) return []
    const out: { b: string; t: CatType; c: CatColor }[] = []
    for (const [b, mats] of catalog)
      for (const types of mats.values())
        for (const t of types)
          for (const c of t.colors) if (norm(`${c.name} ${t.full}`).includes(q) || norm(`${t.full} ${c.name}`).includes(q) || c.code === q) out.push({ b, t, c })
    return out.slice(0, 40)
  }, [catalog, q])

  return (
    <>
      <SearchBox value={search} onChange={setSearch} placeholder="Search brand, colour or code (e.g. jade white, 10100)" />
      {!q && recents.length > 0 && (
        <div className="recents">
          <h3>Recent</h3>
          <div className="chips">
            {recents.map((r) => (
              <button key={r.brand + r.full} className="chip" onClick={() => onLine(r.brand, r.full)}>
                {r.brand === BAMBU ? 'Bambu' : r.brand} · {r.full}
              </button>
            ))}
          </div>
        </div>
      )}
      <ul className="pick-list">
        {brands.map((b) => {
          const mats = catalog.get(b)!
          return (
            <li key={b}>
              <button onClick={() => onBrand(b)}>
                <span className="grow">
                  <span className={'pick-title' + (b === BAMBU ? ' strong' : '')}>{b}</span>
                  <span className="muted small clamp">{[...mats.keys()].join(' · ')}</span>
                </span>
                <span className="muted small">{typeCount(mats)} types</span>
                <Chevron />
              </button>
            </li>
          )
        })}
        {!q && <li><button className="new" onClick={onNew}>＋ New brand</button></li>}
      </ul>
      {hits.length > 0 && (
        <>
          <h3>Colours</h3>
          <ul className="pick-list">
            {hits.map(({ b, t, c }) => {
              const n = inStock(b, t.full, c.name)
              return (
                <li key={b + t.full + c.name}>
                  <button onClick={() => onColor(b, t.full, c)}>
                    <Swatch hex={c.hex} hex2={c.hex2} size={28} />
                    <span className="grow">
                      <span className="pick-title">{c.name}</span>
                      <span className="muted small">{b} {t.full}{n ? ` · ${n} in stock` : ''}</span>
                    </span>
                    <Chevron />
                  </button>
                </li>
              )
            })}
          </ul>
        </>
      )}
      {q && brands.length === 0 && hits.length === 0 && (
        <div className="empty">
          <p>Nothing matches “{search}”.</p>
          <button className="btn" onClick={onNew}>＋ Add “{search.trim()}” as a new brand</button>
        </div>
      )}
    </>
  )
}

export function Confirm({
  brand, full, color, pool, setPool, qty, setQty, business, personal, onAdd, onRemove,
}: {
  brand: string
  full: string
  color: CatColor
  pool: Pool
  setPool: (p: Pool) => void
  qty: number
  setQty: (f: (q: number) => number) => void
  business?: Item
  personal?: Item
  onAdd: () => void
  onRemove: () => void
}) {
  const have = (pool === 'business' ? business : personal)?.qty ?? 0
  return (
    <div className="confirm">
      <div className="detail-head">
        <Swatch hex={color.hex} hex2={color.hex2} size={64} />
        <div>
          <div className="confirm-color">{color.name}</div>
          <div>{brand} {full}</div>
          {color.code && <div className="muted small">Product code {color.code}</div>}
        </div>
      </div>

      <div className="stock-now">
        <div><span className="muted small">Peppercase</span><b>{business?.qty ?? 0}</b></div>
        <div><span className="muted small">Personal</span><b>{personal?.qty ?? 0}</b></div>
      </div>

      <div className="seg" role="radiogroup" aria-label="Which stock">
        {(['business', 'personal'] as Pool[]).map((p) => (
          <button key={p} role="radio" aria-checked={pool === p} className={pool === p ? 'on' : ''} onClick={() => setPool(p)}>
            {POOL_LABEL[p]}
          </button>
        ))}
      </div>

      <div className="big-stepper compact">
        <button type="button" aria-label="One fewer" onClick={() => setQty((q) => Math.max(1, q - 1))}>−</button>
        <div><span className="qty" aria-live="polite">{qty}</span><span className="muted small">spool{qty === 1 ? '' : 's'}</span></div>
        <button type="button" aria-label="One more" onClick={() => setQty((q) => Math.min(99, q + 1))}>+</button>
      </div>

      <div className="action-row">
        <button className="btn danger-outline" disabled={have === 0} onClick={onRemove}>
          − Remove {Math.min(qty, have) || qty}
        </button>
        <button className="btn primary" onClick={onAdd}>＋ Add {qty}</button>
      </div>
      {have === 0 && <p className="muted small center">None in {POOL_LABEL[pool]} stock to remove.</p>}
      {have > 0 && qty > have && <p className="muted small center">Only {have} in {POOL_LABEL[pool]} stock.</p>}
    </div>
  )
}

function NameForm({
  label, placeholder, taken, onSave, initial = '', suggestions = [], hint,
}: {
  label: string
  placeholder: string
  taken: (v: string) => boolean
  onSave: (v: string) => void
  initial?: string
  suggestions?: string[]
  hint?: (v: string) => string
}) {
  const [value, setValue] = useState(initial)
  const dup = value.trim() !== '' && taken(value)
  function submit(e: FormEvent) {
    e.preventDefault()
    if (value.trim() && !dup) onSave(value)
  }
  return (
    <form className="form" onSubmit={submit}>
      <label>{label}<input autoFocus required maxLength={60} placeholder={placeholder} value={value} onChange={(e) => setValue(e.target.value)} /></label>
      {suggestions.length > 0 && (
        <div className="chips">
          {suggestions.map((s) => <button type="button" key={s} className="chip" onClick={() => onSave(s)}>{s}</button>)}
        </div>
      )}
      {hint && hint(value) && <p className="muted small">{hint(value)}</p>}
      {dup && <p className="error">That already exists – go back and pick it from the list.</p>}
      <button className="btn primary" disabled={!value.trim() || dup}>Next</button>
    </form>
  )
}

function NewColorForm({ taken, onSave }: { taken: (v: string) => boolean; onSave: (name: string, hex: string) => void }) {
  const [name, setName] = useState('')
  const [hex, setHex] = useState('#888888')
  const dup = name.trim() !== '' && taken(name)
  function submit(e: FormEvent) {
    e.preventDefault()
    if (name.trim() && !dup) onSave(name, hex.toUpperCase())
  }
  return (
    <form className="form" onSubmit={submit}>
      <div className="row">
        <label className="grow">Colour name<input autoFocus required maxLength={60} placeholder="e.g. Ocean Blue" value={name} onChange={(e) => setName(e.target.value)} /></label>
        <label>Swatch<input type="color" value={hex} onChange={(e) => setHex(e.target.value)} /></label>
      </div>
      {dup && <p className="error">That colour already exists – go back and pick it.</p>}
      <p className="muted small">Saved to your team’s list so it’s there next time, on every phone.</p>
      <button className="btn primary" disabled={!name.trim() || dup}>Save colour</button>
    </form>
  )
}
