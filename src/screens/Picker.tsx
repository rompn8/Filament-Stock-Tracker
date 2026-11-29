import { useMemo, useState, type FormEvent } from 'react'
import { addCatalogEntry, addStock, adjustQty, itemId, useCustomCatalog } from '../data'
import { BAMBU, buildCatalog, type CatColor } from '../catalog'
import { POOL_LABEL, type Item, type Pool } from '../types'
import { Chevron, Sheet, Swatch } from '../components'

type Step = 'brand' | 'type' | 'color' | 'confirm' | 'newBrand' | 'newType' | 'newColor'

interface Props {
  items: Item[]
  teamId: string
  who: string
  defaultPool: Pool
  onClose: () => void
  onDone: (message: string) => void
}

const RECENT_KEY = 'pf.recentTypes'
interface Recent { brand: string; type: string }
function loadRecents(): Recent[] {
  try {
    return JSON.parse(localStorage.getItem(RECENT_KEY) ?? '[]') as Recent[]
  } catch {
    return []
  }
}
function saveRecent(r: Recent) {
  try {
    const list = [r, ...loadRecents().filter((x) => x.brand !== r.brand || x.type !== r.type)].slice(0, 6)
    localStorage.setItem(RECENT_KEY, JSON.stringify(list))
  } catch {
    /* private mode – recents are just a convenience */
  }
}

const norm = (s: string) => s.trim().toLowerCase()

export function PickerSheet({ items, teamId, who, defaultPool, onClose, onDone }: Props) {
  const custom = useCustomCatalog(teamId)
  const catalog = useMemo(() => buildCatalog(custom, items), [custom, items])
  const [history, setHistory] = useState<Step[]>(['brand'])
  const step = history[history.length - 1]
  const go = (s: Step) => setHistory((h) => [...h, s])
  const back = () => setHistory((h) => (h.length > 1 ? h.slice(0, -1) : h))

  const [brand, setBrand] = useState('')
  const [type, setType] = useState('')
  const [color, setColor] = useState<CatColor | null>(null)
  const [search, setSearch] = useState('')
  const [pool, setPool] = useState<Pool>(defaultPool)
  const [qty, setQty] = useState(1)

  const stockOf = (b: string, t: string, c: string, p: Pool) => items.find((i) => i.id === itemId(p, b, t, c))
  const inStock = (b: string, t: string, c: string) => (stockOf(b, t, c, 'business')?.qty ?? 0) + (stockOf(b, t, c, 'personal')?.qty ?? 0)

  function pickBrand(b: string) {
    setBrand(b)
    setSearch('')
    go('type')
  }
  function pickType(b: string, t: string) {
    setBrand(b)
    setType(t)
    setSearch('')
    go('color')
  }
  function pickColor(b: string, t: string, c: CatColor) {
    setBrand(b)
    setType(t)
    setColor(c)
    setQty(1)
    // Default to the pool that already holds this filament, if only one does.
    const biz = stockOf(b, t, c.name, 'business')
    const per = stockOf(b, t, c.name, 'personal')
    if (per && !biz) setPool('personal')
    else if (biz && !per) setPool('business')
    go('confirm')
  }

  const title =
    step === 'brand' ? 'Choose brand'
    : step === 'type' ? brand
    : step === 'color' ? `${brand} ${type}`
    : step === 'confirm' ? 'Add or remove'
    : step === 'newBrand' ? 'New brand'
    : step === 'newType' ? `New ${brand} type`
    : `New ${type} colour`

  return (
    <Sheet title={title} onClose={onClose} onBack={history.length > 1 ? back : undefined} tall closeLabel="Cancel">
      {step === 'brand' && (
        <BrandStep
          catalog={catalog}
          search={search}
          setSearch={setSearch}
          onBrand={pickBrand}
          onType={pickType}
          onColor={pickColor}
          onNew={() => go('newBrand')}
          inStock={inStock}
        />
      )}

      {step === 'type' && (
        <>
          <SearchBox value={search} onChange={setSearch} placeholder={`Search ${brand} types`} show={(catalog.get(brand)?.size ?? 0) > 8} />
          <ul className="pick-list">
            {[...(catalog.get(brand) ?? new Map<string, CatColor[]>())]
              .filter(([t]) => norm(t).includes(norm(search)))
              .map(([t, colors]) => (
                <li key={t}>
                  <button onClick={() => pickType(brand, t)}>
                    <span className="grow">
                      <span className="pick-title">{t}</span>
                      <span className="strip" aria-hidden>
                        {colors.slice(0, 8).map((c) => <Swatch key={c.name} hex={c.hex} hex2={c.hex2} size={14} />)}
                      </span>
                    </span>
                    <span className="muted small">{colors.length}</span>
                    <Chevron />
                  </button>
                </li>
              ))}
            <li><button className="new" onClick={() => go('newType')}>＋ New {brand} type</button></li>
          </ul>
        </>
      )}

      {step === 'color' && (
        <>
          <SearchBox value={search} onChange={setSearch} placeholder="Search colours" show={(catalog.get(brand)?.get(type)?.length ?? 0) > 12} />
          <div className="color-grid">
            {(catalog.get(brand)?.get(type) ?? [])
              .filter((c) => norm(c.name).includes(norm(search)) || (c.code ?? '').includes(search.trim()))
              .map((c) => {
                const n = inStock(brand, type, c.name)
                return (
                  <button key={c.name} className="color-tile" onClick={() => pickColor(brand, type, c)}>
                    <Swatch hex={c.hex} hex2={c.hex2} size={44} />
                    <span className="tile-name">{c.name}</span>
                    {c.code && <span className="muted tiny">{c.code}</span>}
                    {n > 0 && <span className="badge">{n} in stock</span>}
                  </button>
                )
              })}
            <button className="color-tile new" onClick={() => go('newColor')}>
              <span className="swatch plus" aria-hidden>＋</span>
              <span className="tile-name">New colour</span>
            </button>
          </div>
        </>
      )}

      {step === 'confirm' && color && (
        <Confirm
          brand={brand}
          type={type}
          color={color}
          pool={pool}
          setPool={setPool}
          qty={qty}
          setQty={setQty}
          business={stockOf(brand, type, color.name, 'business')}
          personal={stockOf(brand, type, color.name, 'personal')}
          onAdd={() => {
            const current = stockOf(brand, type, color.name, pool)
            addStock(teamId, who, { pool, brand, material: type, color: color.name, colorHex: color.hex, qty, minQty: null }, !current)
            saveRecent({ brand, type })
            onDone(`Added ${qty} × ${color.name} (${type}) to ${POOL_LABEL[pool]}`)
          }}
          onRemove={() => {
            const current = stockOf(brand, type, color.name, pool)
            if (!current) return
            adjustQty(teamId, who, current, -qty)
            saveRecent({ brand, type })
            onDone(`Removed ${Math.min(qty, current.qty)} × ${color.name} (${type}) from ${POOL_LABEL[pool]}`)
          }}
        />
      )}

      {step === 'newBrand' && (
        <NameForm
          label="Brand name"
          placeholder="e.g. Aurarum"
          taken={(v) => [...catalog.keys()].some((b) => norm(b) === norm(v))}
          onSave={(v) => {
            setBrand(v.trim())
            go('newType')
          }}
        />
      )}
      {step === 'newType' && (
        <NameForm
          label="Type"
          placeholder="e.g. PLA+, PETG, TPU 95A"
          taken={(v) => [...(catalog.get(brand)?.keys() ?? [])].some((t) => norm(t) === norm(v))}
          onSave={(v) => {
            setType(v.trim())
            go('newColor')
          }}
        />
      )}
      {step === 'newColor' && (
        <NewColorForm
          taken={(v) => (catalog.get(brand)?.get(type) ?? []).some((c) => norm(c.name) === norm(v))}
          onSave={(name, hex) => {
            addCatalogEntry(teamId, who, { brand, material: type, color: name.trim(), hex })
            // Replace the "new…" steps in the back-stack so Back returns to the colour list.
            setHistory((h) => [...h.filter((s) => !s.startsWith('new')), ...(h.includes('color') ? [] : ['color' as Step])])
            pickColor(brand, type, { name: name.trim(), hex, custom: true })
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
  catalog, search, setSearch, onBrand, onType, onColor, onNew, inStock,
}: {
  catalog: ReturnType<typeof buildCatalog>
  search: string
  setSearch: (v: string) => void
  onBrand: (b: string) => void
  onType: (b: string, t: string) => void
  onColor: (b: string, t: string, c: CatColor) => void
  onNew: () => void
  inStock: (b: string, t: string, c: string) => number
}) {
  const q = norm(search)
  const recents = loadRecents().filter((r) => catalog.get(r.brand)?.has(r.type))
  const brands = [...catalog.keys()].filter((b) => norm(b).includes(q))
  // Typing a colour name ("jade", "silk gold") finds it across every brand and type.
  const colorHits = useMemo(() => {
    if (q.length < 3) return []
    const hits: { b: string; t: string; c: CatColor }[] = []
    for (const [b, types] of catalog)
      for (const [t, colors] of types)
        for (const c of colors) if (norm(`${c.name} ${t}`).includes(q) || c.code === q) hits.push({ b, t, c })
    return hits.slice(0, 30)
  }, [catalog, q])

  return (
    <>
      <SearchBox value={search} onChange={setSearch} placeholder="Search brand or colour (e.g. jade white)" />
      {!q && recents.length > 0 && (
        <div className="recents">
          <h3>Recent</h3>
          <div className="chips">
            {recents.map((r) => (
              <button key={r.brand + r.type} className="chip" onClick={() => onType(r.brand, r.type)}>
                {r.brand === BAMBU ? 'Bambu' : r.brand} · {r.type}
              </button>
            ))}
          </div>
        </div>
      )}
      <ul className="pick-list">
        {brands.map((b) => (
          <li key={b}>
            <button onClick={() => onBrand(b)}>
              <span className={'grow pick-title' + (b === BAMBU ? ' strong' : '')}>{b}</span>
              <span className="muted small">{catalog.get(b)!.size} types</span>
              <Chevron />
            </button>
          </li>
        ))}
        {!q && <li><button className="new" onClick={onNew}>＋ New brand</button></li>}
      </ul>
      {colorHits.length > 0 && (
        <>
          <h3>Colours</h3>
          <ul className="pick-list">
            {colorHits.map(({ b, t, c }) => {
              const n = inStock(b, t, c.name)
              return (
                <li key={b + t + c.name}>
                  <button onClick={() => onColor(b, t, c)}>
                    <Swatch hex={c.hex} hex2={c.hex2} size={28} />
                    <span className="grow">
                      <span className="pick-title">{c.name}</span>
                      <span className="muted small">{b} {t}{n ? ` · ${n} in stock` : ''}</span>
                    </span>
                    <Chevron />
                  </button>
                </li>
              )
            })}
          </ul>
        </>
      )}
      {q && brands.length === 0 && colorHits.length === 0 && (
        <div className="empty">
          <p>Nothing matches “{search}”.</p>
          <button className="btn" onClick={onNew}>＋ Add “{search.trim()}” as a new brand</button>
        </div>
      )}
    </>
  )
}

function Confirm({
  brand, type, color, pool, setPool, qty, setQty, business, personal, onAdd, onRemove,
}: {
  brand: string
  type: string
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
          <div>{brand} {type}</div>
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

function NameForm({ label, placeholder, taken, onSave }: { label: string; placeholder: string; taken: (v: string) => boolean; onSave: (v: string) => void }) {
  const [value, setValue] = useState('')
  const dup = value.trim() !== '' && taken(value)
  function submit(e: FormEvent) {
    e.preventDefault()
    if (value.trim() && !dup) onSave(value)
  }
  return (
    <form className="form" onSubmit={submit}>
      <label>{label}<input autoFocus required maxLength={60} placeholder={placeholder} value={value} onChange={(e) => setValue(e.target.value)} /></label>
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
