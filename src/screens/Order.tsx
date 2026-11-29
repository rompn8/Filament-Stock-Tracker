import { useEffect, useMemo, useState } from 'react'
import { receiveOrder, updateItem } from '../data'
import { POOL_LABEL, stockState, toOrder, type Item, type Pool } from '../types'
import { Sheet, Swatch } from '../components'
import { shopUrl } from '../catalog'
import { isNativeApp } from '../native/nfc'
import { openInNewTab } from '../native/openLink'

const byName = (a: Item, b: Item) => a.brand.localeCompare(b.brand) || a.material.localeCompare(b.material) || a.color.localeCompare(b.color)
const dateFmt = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short', year: 'numeric' })

/** Text version of the order list, grouped by product line, for messaging a supplier or partner. */
function orderText(list: Item[]) {
  const lines = new Map<string, string[]>()
  for (const i of list) {
    const k = `${i.brand} ${i.material}`
    lines.set(k, [...(lines.get(k) ?? []), `${i.color} × ${toOrder(i)}`])
  }
  const total = list.reduce((n, i) => n + toOrder(i), 0)
  return [
    `Filament to order – ${dateFmt.format(new Date())} (${total} spools)`,
    ...[...lines].map(([k, cols]) => `\n${k}\n${cols.map((c) => `• ${c}`).join('\n')}`),
  ].join('\n')
}

export function OrderScreen({ items, teamId, who }: { items: Item[]; teamId: string; who: string }) {
  const [toast, setToast] = useState<string | null>(null)
  const [editing, setEditing] = useState<string | null>(null)
  useEffect(() => {
    if (!toast) return
    const t = setTimeout(() => setToast(null), 3000)
    return () => clearTimeout(t)
  }, [toast])

  const need = useMemo(() => items.filter((i) => toOrder(i) > 0).sort(byName), [items])
  const ordered = useMemo(() => items.filter((i) => (i.onOrder ?? 0) > 0).sort(byName), [items])
  const tracked = items.filter((i) => i.minQty).length
  const spools = need.reduce((n, i) => n + toOrder(i), 0)

  async function share(pool: Pool | 'all') {
    const list = need.filter((i) => pool === 'all' || i.pool === pool)
    const text = orderText(list)
    try {
      if (navigator.share) {
        await navigator.share({ title: 'Filament to order', text })
        return
      }
    } catch (e) {
      if ((e as Error).name === 'AbortError') return
    }
    try {
      await navigator.clipboard.writeText(text)
      setToast('Order list copied – paste it into a message or email.')
    } catch {
      setToast('Couldn’t share or copy on this device.')
    }
  }

  const pools: Pool[] = ['business', 'personal']
  return (
    <div className="page">
      <div className="summary">
        <div><b>{need.length}</b><span className="muted small">colours below minimum</span></div>
        <div><b>{spools}</b><span className="muted small">spools to order</span></div>
        <div><b>{ordered.reduce((n, i) => n + (i.onOrder ?? 0), 0)}</b><span className="muted small">on order</span></div>
      </div>

      {tracked === 0 && (
        <div className="empty">
          <p>No minimums set yet.</p>
          <p className="muted">Open a filament on the Stock tab and set “Minimum to keep”, or import your spreadsheet from the Team tab.</p>
        </div>
      )}
      {tracked > 0 && need.length === 0 && (
        <div className="empty">
          <p>✓ Everything is at or above its minimum.</p>
        </div>
      )}

      {pools.map((pool) => {
        const list = need.filter((i) => i.pool === pool)
        if (!list.length) return null
        return (
          <section key={pool}>
            <div className="section-head">
              <h3>{POOL_LABEL[pool]} – to order</h3>
              <button className="link" onClick={() => void share(pool)}>Share list</button>
            </div>
            <ul className="order-list to-order">
              {list.map((i) => {
                const n = toOrder(i)
                const state = stockState(i)
                return (
                  <li key={i.id}>
                    <Swatch hex={i.colorHex} size={30} />
                    <div className="grow">
                      <div className="item-color">{i.color}</div>
                      <div className="muted small">{i.brand} {i.material}</div>
                      <div className="small item-sub">
                        <span className={'state ' + state}>{state === 'out' ? 'Out' : 'Low'}</span>
                        <span className="muted">have {i.qty} · min {i.minQty}{i.onOrder ? ` · ${i.onOrder} on order` : ''}</span>
                      </div>
                    </div>
                    <div className="order-need" aria-label={`Order ${n}`}>
                      <b>{n}</b>
                      <span className="muted tiny">to order</span>
                    </div>
                    <div className="order-actions">
                      <ShopLink item={i} />
                      <button className="btn small-btn icon-only" aria-label={`Set shop link for ${i.color}`} title="Set shop link" onClick={() => setEditing(i.id)}>✎</button>
                      <button className="btn small-btn" onClick={() => updateItem(teamId, who, i, { onOrder: (i.onOrder ?? 0) + n })}>
                        Ordered
                      </button>
                    </div>
                  </li>
                )
              })}
            </ul>
          </section>
        )
      })}

      {ordered.length > 0 && (
        <section>
          <h3>On order</h3>
          <ul className="order-list">
            {ordered.map((i) => (
              <li key={i.id}>
                <Swatch hex={i.colorHex} size={30} />
                <div className="grow">
                  <div className="item-color">{i.color}</div>
                  <div className="muted small">{i.brand} {i.material} · {POOL_LABEL[i.pool]}</div>
                </div>
                <div className="order-need">
                  <b>{i.onOrder}</b>
                  <button className="btn small-btn" onClick={() => { receiveOrder(teamId, who, i); setToast(`${i.onOrder} × ${i.color} added to stock.`) }}>
                    Arrived
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}
      {toast && <div className="toast" role="status">{toast}</div>}
      {editing && items.find((i) => i.id === editing) && (
        <ShopLinkSheet
          item={items.find((i) => i.id === editing)!}
          onSave={(url) => {
            const item = items.find((i) => i.id === editing)!
            updateItem(teamId, who, item, { shopUrl: url })
            setEditing(null)
            setToast(url ? `Shop link saved for ${item.color}.` : `${item.color} uses the standard shop link again.`)
          }}
          onClose={() => setEditing(null)}
        />
      )}
    </div>
  )
}

/** Paste the exact product page (e.g. the AU refill page) once; Shop uses it from then on, for the whole team. */
function ShopLinkSheet({ item, onSave, onClose }: { item: Item; onSave: (url: string) => void; onClose: () => void }) {
  const [url, setUrl] = useState(item.shopUrl ?? '')
  const trimmed = url.trim()
  let valid = trimmed === ''
  try {
    valid = valid || new URL(trimmed).protocol === 'https:'
  } catch {
    valid = false
  }
  return (
    <Sheet title={`Shop link – ${item.color}`} onClose={onClose} closeLabel="Cancel">
      <div className="form">
        <p className="muted small">
          {item.brand} {item.material} · {item.color}
        </p>
        <ol className="steps small">
          <li>Tap <b>Shop</b>, pick this colour (and <b>Refill</b> if you prefer) on the brand’s site.</li>
          <li>Copy the page address (Chrome: ⋮ → Share → Copy, or the address bar).</li>
          <li>Paste it here and save. Shop opens this page from now on, for both of you.</li>
        </ol>
        <label>
          Page address
          <input type="url" inputMode="url" autoFocus placeholder="https://au.store.bambulab.com/products/…?id=…" value={url} onChange={(e) => setUrl(e.target.value)} />
        </label>
        {!valid && <p className="error">That doesn’t look like a web address starting with https://</p>}
        <p className="muted tiny">Standard link: {shopUrl(item.brand, item.material, item.color)}</p>
        <button className="btn primary" disabled={!valid || trimmed === (item.shopUrl ?? '')} onClick={() => onSave(trimmed)}>
          Save link
        </button>
        {item.shopUrl && <button className="btn" onClick={() => onSave('')}>Use the standard link instead</button>}
      </div>
    </Sheet>
  )
}

/** Opens the brand's page for this exact filament in a new tab. */
function ShopLink({ item }: { item: Item }) {
  const url = item.shopUrl || shopUrl(item.brand, item.material, item.color)
  return (
    <a
      className="btn small-btn shop-btn"
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={`Shop for ${item.brand} ${item.material} ${item.color} (opens in a new tab)`}
      onClick={(e) => {
        if (isNativeApp) {
          e.preventDefault()
          openInNewTab(url)
        }
      }}
    >
      Shop ↗
    </a>
  )
}
