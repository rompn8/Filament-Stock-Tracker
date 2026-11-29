import { useEffect, useMemo, useRef, useState } from 'react'
import { adjustQty, deleteItem, receiveOrder, updateItem } from '../data'
import { POOL_LABEL, stockState, toOrder, type Item, type Pool } from '../types'
import { Sheet, Swatch } from '../components'
import { PickerSheet } from './Picker'
import { codeFor } from '../catalog'

type Filter = 'all' | Pool

export function StockScreen({ items, teamId, who, onShowOrders }: { items: Item[]; teamId: string; who: string; onShowOrders?: () => void }) {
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
  const needing = items.filter((i) => toOrder(i) > 0)
  const remove = (i: Item) => {
    const alert = adjustQty(teamId, who, i, -1)
    if (alert) setToast(alert)
  }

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
      {needing.length > 0 && !searching && (
        <button className="alert-banner" onClick={onShowOrders}>
          <span>
            <b>{needing.length} colour{needing.length === 1 ? '' : 's'} below minimum</b>
            <span className="small"> · {needing.reduce((n, i) => n + toOrder(i), 0)} spools to order</span>
          </span>
          <span aria-hidden>›</span>
        </button>
      )}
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
                    <span className="muted small item-sub">
                      {filter === 'all' && <span className={'pool ' + i.pool}>{POOL_LABEL[i.pool]}</span>}
                      <StateTag item={i} />
                    </span>
                  </span>
                </button>
                <div className="stepper">
                  <button aria-label={`Remove one ${i.color}`} disabled={i.qty === 0} onClick={() => remove(i)}>−</button>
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

      {openItem && <ItemSheet item={openItem} teamId={teamId} who={who} onClose={() => setOpen(null)} onAlert={setToast} />}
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

/** "Out" / "Low" / "min 2" / "2 on order" under a filament's name. */
export function StateTag({ item }: { item: Item }) {
  const state = stockState(item)
  return (
    <>
      {state === 'out' && <span className="state out">Out of stock</span>}
      {state === 'low' && <span className="state low">Low</span>}
      {state === 'untracked' && item.qty === 0 && <span className="state out">Out of stock</span>}
      {item.minQty ? <span className="muted">min {item.minQty}</span> : null}
      {item.onOrder ? <span className="state ordered">{item.onOrder} on order</span> : null}
    </>
  )
}

function MiniStepper({ label, value, onChange, hint }: { label: string; value: number; onChange: (v: number) => void; hint?: string }) {
  // Quick taps add up locally and are saved once you pause, so a saved value arriving mid-tapping can't undo a tap.
  const [v, setV] = useState(value)
  const pending = useRef<ReturnType<typeof setTimeout> | null>(null)
  useEffect(() => {
    if (!pending.current) setV(value)
  }, [value])
  useEffect(() => () => {
    if (pending.current) clearTimeout(pending.current)
  }, [])
  const set = (n: number) => {
    setV(n)
    if (pending.current) clearTimeout(pending.current)
    pending.current = setTimeout(() => {
      pending.current = null
      onChange(n)
    }, 500)
  }
  return (
    <div className="mini-row">
      <div className="grow">
        <div>{label}</div>
        {hint && <div className="muted small">{hint}</div>}
      </div>
      <div className="stepper">
        <button aria-label={`${label}: one fewer`} disabled={v === 0} onClick={() => set(Math.max(0, v - 1))}>−</button>
        <span className="qty">{v}</span>
        <button aria-label={`${label}: one more`} onClick={() => set(v + 1)}>+</button>
      </div>
    </div>
  )
}

function ItemSheet({ item, teamId, who, onClose, onAlert }: { item: Item; teamId: string; who: string; onClose: () => void; onAlert: (m: string) => void }) {
  const [notes, setNotes] = useState(item.notes)
  const need = toOrder(item)
  return (
    <Sheet title={item.color} onClose={onClose}>
      <div className="detail-head">
        <Swatch hex={item.colorHex} size={56} />
        <div>
          <div><b>{item.brand}</b> {item.material}</div>
          <div className="muted small item-sub">{POOL_LABEL[item.pool]} stock <StateTag item={item} /></div>
        </div>
      </div>
      <div className="big-stepper">
        <button disabled={item.qty === 0} onClick={() => { const a = adjustQty(teamId, who, item, -1); if (a) onAlert(a) }}>−</button>
        <div><span className="qty">{item.qty}</span><span className="muted small">in stock</span></div>
        <button onClick={() => adjustQty(teamId, who, item, +1)}>+</button>
      </div>
      <div className="card mini-card">
        <MiniStepper
          label="Minimum to keep"
          hint={item.minQty ? (need > 0 ? `Order ${need} to get back to ${item.minQty}` : 'Stock is at or above the minimum') : 'Not tracked – set a minimum to get order alerts'}
          value={item.minQty ?? 0}
          onChange={(v) => updateItem(teamId, who, item, { minQty: v || null })}
        />
        <MiniStepper label="On order" hint="Ordered, not arrived yet" value={item.onOrder ?? 0} onChange={(v) => updateItem(teamId, who, item, { onOrder: v })} />
        {(item.onOrder ?? 0) > 0 && (
          <button className="btn" onClick={() => receiveOrder(teamId, who, item)}>✓ {item.onOrder} arrived – add to stock</button>
        )}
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
