import { useMemo, useState, type FormEvent } from 'react'
import { addStock, adjustQty, deleteItem, itemId, updateItem } from '../data'
import { POOL_LABEL, type Item, type Pool } from '../types'

type Filter = 'all' | Pool

export function Swatch({ hex, size = 28 }: { hex: string | null; size?: number }) {
  return (
    <span
      className={'swatch' + (hex ? '' : ' none')}
      style={{ width: size, height: size, background: hex ?? undefined }}
      aria-hidden
    />
  )
}

export function StockScreen({ items, teamId, who }: { items: Item[]; teamId: string; who: string }) {
  const [filter, setFilter] = useState<Filter>('all')
  const [search, setSearch] = useState('')
  const [open, setOpen] = useState<string | null>(null)
  const [adding, setAdding] = useState(false)

  const groups = useMemo(() => {
    const s = search.trim().toLowerCase()
    const list = items
      .filter((i) => filter === 'all' || i.pool === filter)
      .filter((i) => !s || `${i.brand} ${i.material} ${i.color} ${i.notes}`.toLowerCase().includes(s))
      .sort((a, b) => a.brand.localeCompare(b.brand) || a.material.localeCompare(b.material) || a.color.localeCompare(b.color))
    const map = new Map<string, Item[]>()
    for (const i of list) {
      const k = `${i.brand} ${i.material}`
      map.set(k, [...(map.get(k) ?? []), i])
    }
    return [...map.entries()]
  }, [items, filter, search])

  const total = items.filter((i) => filter === 'all' || i.pool === filter).reduce((n, i) => n + i.qty, 0)
  const openItem = items.find((i) => i.id === open)

  return (
    <div className="page">
      <div className="seg" role="tablist">
        {(['all', 'business', 'personal'] as Filter[]).map((f) => (
          <button key={f} role="tab" aria-selected={filter === f} className={filter === f ? 'on' : ''} onClick={() => setFilter(f)}>
            {f === 'all' ? 'All' : POOL_LABEL[f]}
          </button>
        ))}
      </div>
      <input className="search" type="search" placeholder="Search colour, brand, type…" value={search} onChange={(e) => setSearch(e.target.value)} />
      <p className="muted small">{total} spool{total === 1 ? '' : 's'} in stock</p>

      {groups.length === 0 && (
        <div className="empty">
          <p>{items.length === 0 ? 'No filament yet.' : 'Nothing matches.'}</p>
          {items.length === 0 && <p className="muted">Tap <b>+ Add</b> to add your first spools.</p>}
        </div>
      )}

      {groups.map(([group, list]) => (
        <section key={group} className="group">
          <h3>{group}</h3>
          <ul className="items">
            {list.map((i) => (
              <li key={i.id} className={i.qty === 0 ? 'out' : ''}>
                <button className="item-main" onClick={() => setOpen(i.id)}>
                  <Swatch hex={i.colorHex} />
                  <span className="item-text">
                    <span className="item-color">{i.color}</span>
                    <span className="muted small">
                      {filter === 'all' && <span className={'pool ' + i.pool}>{POOL_LABEL[i.pool]}</span>}
                      {i.qty === 0 ? 'Out of stock' : ''}
                    </span>
                  </span>
                </button>
                <div className="stepper">
                  <button aria-label={`Remove one ${i.color}`} disabled={i.qty === 0} onClick={() => adjustQty(teamId, who, i, -1)}>−</button>
                  <span className="qty">{i.qty}</span>
                  <button aria-label={`Add one ${i.color}`} onClick={() => adjustQty(teamId, who, i, +1)}>+</button>
                </div>
              </li>
            ))}
          </ul>
        </section>
      ))}

      <button className="fab" onClick={() => setAdding(true)}>+ Add</button>

      {openItem && <ItemSheet item={openItem} teamId={teamId} who={who} onClose={() => setOpen(null)} />}
      {adding && <AddSheet items={items} teamId={teamId} who={who} defaultPool={filter === 'personal' ? 'personal' : 'business'} onClose={() => setAdding(false)} />}
    </div>
  )
}

function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div className="sheet" role="dialog" aria-label={title} onClick={(e) => e.stopPropagation()}>
        <header>
          <h2>{title}</h2>
          <button className="link" onClick={onClose}>Done</button>
        </header>
        {children}
      </div>
    </div>
  )
}

function ItemSheet({ item, teamId, who, onClose }: { item: Item; teamId: string; who: string; onClose: () => void }) {
  const [notes, setNotes] = useState(item.notes)
  return (
    <Sheet title={item.color} onClose={onClose}>
      <div className="detail-head">
        <Swatch hex={item.colorHex} size={56} />
        <div>
          <div><b>{item.brand}</b> {item.material}</div>
          <div className="muted small">{POOL_LABEL[item.pool]} stock</div>
        </div>
      </div>
      <div className="big-stepper">
        <button disabled={item.qty === 0} onClick={() => adjustQty(teamId, who, item, -1)}>−</button>
        <div><span className="qty">{item.qty}</span><span className="muted small">spools</span></div>
        <button onClick={() => adjustQty(teamId, who, item, +1)}>+</button>
      </div>
      <label className="form">
        Notes
        <textarea rows={2} value={notes} maxLength={1000} onChange={(e) => setNotes(e.target.value)} onBlur={() => notes !== item.notes && updateItem(teamId, who, item, { notes })} placeholder="e.g. shelf B, opened spool in AMS slot 2" />
      </label>
      {item.updatedBy && <p className="muted small">Last change by {item.updatedBy}</p>}
      <button
        className="link danger"
        onClick={() => {
          if (confirm(`Delete ${item.brand} ${item.material} – ${item.color} from the list? History is kept.`)) {
            deleteItem(teamId, item)
            onClose()
          }
        }}
      >
        Delete this filament from the list
      </button>
    </Sheet>
  )
}

/** Stage 1: plain add form. Stage 2 replaces this with brand > type > colour menus. */
function AddSheet({ items, teamId, who, defaultPool, onClose }: { items: Item[]; teamId: string; who: string; defaultPool: Pool; onClose: () => void }) {
  const [pool, setPool] = useState<Pool>(defaultPool)
  const [brand, setBrand] = useState('Bambu Lab')
  const [material, setMaterial] = useState('PLA Basic')
  const [color, setColor] = useState('')
  const [hex, setHex] = useState('#888888')
  const [qty, setQty] = useState(1)
  const brands = [...new Set(['Bambu Lab', ...items.map((i) => i.brand)])]
  const materials = [...new Set(['PLA Basic', 'PLA Matte', 'PETG HF', ...items.map((i) => i.material)])]

  function submit(e: FormEvent) {
    e.preventDefault()
    const id = itemId(pool, brand, material, color)
    addStock(teamId, who, { pool, brand, material, color, colorHex: hex, qty, minQty: null }, !items.some((i) => i.id === id))
    onClose()
  }

  return (
    <Sheet title="Add filament" onClose={onClose}>
      <form className="form" onSubmit={submit}>
        <div className="seg">
          {(['business', 'personal'] as Pool[]).map((p) => (
            <button type="button" key={p} className={pool === p ? 'on' : ''} onClick={() => setPool(p)}>{POOL_LABEL[p]}</button>
          ))}
        </div>
        <label>Brand<input required list="brands" value={brand} maxLength={60} onChange={(e) => setBrand(e.target.value)} /></label>
        <datalist id="brands">{brands.map((b) => <option key={b} value={b} />)}</datalist>
        <label>Type<input required list="materials" value={material} maxLength={60} onChange={(e) => setMaterial(e.target.value)} /></label>
        <datalist id="materials">{materials.map((m) => <option key={m} value={m} />)}</datalist>
        <div className="row">
          <label className="grow">Colour name<input required value={color} maxLength={60} placeholder="e.g. Jade White" onChange={(e) => setColor(e.target.value)} /></label>
          <label>Colour<input type="color" value={hex} onChange={(e) => setHex(e.target.value)} /></label>
        </div>
        <div className="form-field">
          <span className="muted">Spools to add</span>
          <div className="big-stepper compact">
            <button type="button" aria-label="One fewer" onClick={() => setQty((q) => Math.max(1, q - 1))}>−</button>
            <span className="qty" aria-live="polite">{qty}</span>
            <button type="button" aria-label="One more" onClick={() => setQty((q) => q + 1)}>+</button>
          </div>
        </div>
        <button className="btn primary">Add {qty} spool{qty === 1 ? '' : 's'}</button>
        <p className="muted small">Brand → type → colour pick lists arrive in stage 2.</p>
      </form>
    </Sheet>
  )
}
