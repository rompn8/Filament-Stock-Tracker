import { useEffect, useMemo, useState } from 'react'
import { adjustQty, deleteItem, updateItem } from '../data'
import { POOL_LABEL, type Item, type Pool } from '../types'
import { Sheet, Swatch } from '../components'
import { PickerSheet } from './Picker'
import { codeFor } from '../catalog'


type Filter = 'all' | Pool

export function StockScreen({ items, teamId, who }: { items: Item[]; teamId: string; who: string }) {
  const [filter, setFilter] = useState<Filter>('all')
  const [search, setSearch] = useState('')
  const [open, setOpen] = useState<string | null>(null)
  const [adding, setAdding] = useState<false | { search: string }>(false)
  const [toast, setToast] = useState<string | null>(null)
  useEffect(() => {
    if (!toast) return
    const t = setTimeout(() => setToast(null), 3500)
    return () => clearTimeout(t)
  }, [toast])

  const groups = useMemo(() => {
    const s = search.trim().toLowerCase()
    const list = items
      .filter((i) => filter === 'all' || i.pool === filter)
      .filter((i) => !s || `${i.brand} ${i.material} ${i.color} ${i.notes} ${codeFor(i.brand, i.material, i.color) ?? ''}`.toLowerCase().includes(s))
      .sort((a, b) => a.brand.localeCompare(b.brand) || a.material.localeCompare(b.material) || a.color.localeCompare(b.color))
    const map = new Map<string, Item[]>()
    for (const i of list) {
      const k = `${i.brand} ${i.material}`
      map.set(k, [...(map.get(k) ?? []), i])
    }
    return [...map.entries()]
  }, [items, filter, search])

  const total = items.filter((i) => filter === 'all' || i.pool === filter).reduce((n, i) => n + i.qty, 0)
  const shown = groups.reduce((n, [, list]) => n + list.reduce((m, i) => m + i.qty, 0), 0)
  const searching = search.trim() !== ''
  const plural = (n: number) => `${n} spool${n === 1 ? '' : 's'}`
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
      <input className="search" type="search" placeholder="Search colour, brand, type or code…" value={search} onChange={(e) => setSearch(e.target.value)} />
      <p className="muted small" aria-live="polite">
        {searching ? `${plural(shown)} ${shown === 1 ? 'matches' : 'match'} “${search.trim()}” · ${total} in stock` : `${plural(total)} in stock`}
      </p>

      {groups.length === 0 && (
        <div className="empty">
          <p>{items.length === 0 ? 'No filament yet.' : `Nothing in stock matches “${search.trim()}”.`}</p>
          {items.length > 0 && search.trim().length >= 2 && (
            <button className="btn" onClick={() => setAdding({ search: search.trim() })}>Search all filaments for “{search.trim()}”</button>
          )}
          {items.length === 0 && <p className="muted">Tap <b>Add / Remove</b> to add your first spools.</p>}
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

      <button className="fab" onClick={() => setAdding({ search: '' })}>
        <span aria-hidden>＋</span> Add / Remove
      </button>
      {toast && <div className="toast" role="status">{toast}</div>}

      {openItem && <ItemSheet item={openItem} teamId={teamId} who={who} onClose={() => setOpen(null)} />}
      {adding && (
        <PickerSheet
          initialSearch={adding.search}
          items={items}
          teamId={teamId}
          who={who}
          defaultPool={filter === 'personal' ? 'personal' : 'business'}
          onClose={() => setAdding(false)}
          onDone={(msg) => {
            setAdding(false)
            setToast(msg)
          }}
        />
      )}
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
