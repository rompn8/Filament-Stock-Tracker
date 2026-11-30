import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { PluginListenerHandle } from '@capacitor/core'
import { BambuNfc, type NfcStatus } from '../native/nfc'
import { isBambuTag, matchTag, parseBambuTag, type BambuTag, type TagMatch } from '../native/bambuTag'
import { addStock, adjustQty, itemId, recordSpool, saveTagFix, tagFixKey, useCustomCatalog, useSpool, useTagFixes } from '../data'
import { BAMBU, buildCatalog, findType, type Catalog, type CatColor, type CatType } from '../catalog'
import { POOL_LABEL, type Item, type Pool } from '../types'
import { Sheet, Swatch } from '../components'
import { LabelScan } from './LabelScan'

interface Scanned {
  tag: BambuTag
  match: TagMatch | null
  fixed: boolean
}

interface Done {
  key: number
  text: string
  hex: string
}

const fmtDate = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short' })

export function ScanScreen({ items, teamId, who }: { items: Item[]; teamId: string; who: string }) {
  const custom = useCustomCatalog(teamId)
  const catalog = useMemo(() => buildCatalog(custom, items), [custom, items])
  const fixes = useTagFixes(teamId)
  const [status, setStatus] = useState<NfcStatus | null>(null)
  const [scanned, setScanned] = useState<Scanned | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [done, setDone] = useState<Done[]>([])
  const [lastSeen, setLastSeen] = useState<{ uid: string; techs: string; at: Date; result: string } | null>(null)

  // Latest values for the native callbacks.
  const live = useRef({ catalog, fixes, open: false })
  live.current = { catalog, fixes, open: scanned !== null }

  const resolve = useCallback((tag: BambuTag): Scanned => {
    const { catalog: cat, fixes: fx } = live.current
    const fix = fx[tagFixKey(tag.variantId, tag.colorHex)]
    if (fix) {
      const t = findType(cat, BAMBU, fix.full)
      const color = t?.type.colors.find((c) => c.name === fix.color)
      if (t && color) return { tag, match: { material: t.material, type: t.type, color, confidence: 'exact' }, fixed: true }
    }
    return { tag, match: matchTag(cat, tag), fixed: false }
  }, [])

  const refreshStatus = useCallback(() => BambuNfc.status().then(setStatus).catch(() => setStatus({ nfc: false, enabled: false, mifareClassic: false })), [])

  useEffect(() => {
    void refreshStatus()
    const onFocus = () => void refreshStatus() // e.g. back from NFC settings
    document.addEventListener('visibilitychange', onFocus)
    return () => document.removeEventListener('visibilitychange', onFocus)
  }, [refreshStatus])

  const [mode, setMode] = useState<'tag' | 'label'>('tag')
  const ready = !!status?.nfc && status.enabled && mode === 'tag'
  useEffect(() => {
    if (!ready) return
    const handles: Promise<PluginListenerHandle>[] = [
      BambuNfc.addListener('tagSeen', (e) => setLastSeen({ uid: e.uid, techs: e.techs, at: new Date(), result: 'detected…' })),
      BambuNfc.addListener('tag', (e) => {
        setLastSeen((l) => (l ? { ...l, result: 'read OK' } : l))
        if (live.current.open) return // finish the current spool first
        const tag = parseBambuTag(Object.fromEntries(Object.entries(e.blocks).map(([k, v]) => [Number(k), v])))
        if (!isBambuTag(tag)) {
          setError('That tag has no Bambu Lab spool data.')
          return
        }
        setError(null)
        setScanned(resolve(tag))
      }),
      BambuNfc.addListener('scanError', (e) => {
        setError(e.message)
        setLastSeen((l) => (l ? { ...l, result: `failed: ${e.code}` } : l))
      }),
    ]
    void BambuNfc.startScan().catch((e: Error) => setError(e.message))
    return () => {
      void BambuNfc.stopScan()
      handles.forEach((h) => void h.then((x) => x.remove()))
    }
  }, [ready, resolve])

  useEffect(() => {
    if (!error) return
    const t = setTimeout(() => setError(null), 5000)
    return () => clearTimeout(t)
  }, [error])

  return (
    <div className="page scan-page">
      <div className="seg" role="tablist" aria-label="Scan with">
        <button role="tab" aria-selected={mode === 'tag'} className={mode === 'tag' ? 'on' : ''} onClick={() => setMode('tag')}>RFID tag</button>
        <button role="tab" aria-selected={mode === 'label'} className={mode === 'label' ? 'on' : ''} onClick={() => setMode('label')}>Label photo</button>
      </div>

      {mode === 'label' && (
        <LabelScan
          catalog={catalog}
          items={items}
          teamId={teamId}
          who={who}
          fixes={fixes}
          onDone={(text, hex) => setDone((d) => [{ key: Date.now(), text, hex }, ...d].slice(0, 30))}
        />
      )}

      {mode === 'tag' && (
        <>
      {status === null && <p className="muted">Starting NFC…</p>}
        {status && !status.nfc && (
        <div className="card notice">
          <b>This phone has no NFC.</b>
          <p className="muted">Use Add / Remove on the Stock tab instead.</p>
        </div>
        )}
        {status?.nfc && !status.enabled && (
        <div className="card notice">
          <b>NFC is turned off.</b>
          <button className="btn primary" onClick={() => void BambuNfc.openNfcSettings()}>Turn on NFC</button>
        </div>
        )}
        {ready && (
        <>
          <div className={'scan-target' + (error ? ' err' : '')} aria-live="polite">
            <div className="pulse" aria-hidden>
              <svg width="72" height="72" viewBox="0 0 48 48" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
                <circle cx="24" cy="24" r="19" />
                <circle cx="24" cy="24" r="6" />
                <path d="M33 15c2.4 2.4 3.8 5.6 3.8 9s-1.4 6.6-3.8 9M15 33c-2.4-2.4-3.8-5.6-3.8-9s1.4-6.6 3.8-9" />
              </svg>
            </div>
            <b>{error ?? 'Ready to scan'}</b>
            <span className="muted small">
              Hold the back of the phone flat against the side of the spool, over the tag, for a second.
            </span>
          </div>
          {!status.mifareClassic && (
            <p className="card notice small">
              This phone may not support the MIFARE Classic tags Bambu uses. If nothing happens when you scan, use Add / Remove
              on the Stock tab instead.
            </p>
          )}
        </>
        )}

        {ready && (
        <p className="muted tiny center diag">
          {lastSeen
            ? `Last tag: ${lastSeen.uid} · ${lastSeen.techs} · ${lastSeen.result} · ${lastSeen.at.toLocaleTimeString()}`
            : 'No tag detected yet.'}
        </p>
        )}

        </>
      )}

      {done.length > 0 && (
        <section>
          <h3>This session</h3>
          <ul className="log">
            {done.map((d) => (
              <li key={d.key}>
                <Swatch hex={d.hex} size={22} />
                <div className="grow">{d.text}</div>
              </li>
            ))}
          </ul>
        </section>
      )}

      {scanned && (
        <ScanResult
          scanned={scanned}
          catalog={catalog}
          items={items}
          teamId={teamId}
          who={who}
          onFix={(color, full) => {
            saveTagFix(teamId, who, tagFixKey(scanned.tag.variantId, scanned.tag.colorHex), { full, color: color.name })
            const t = findType(catalog, BAMBU, full)
            if (t) setScanned({ ...scanned, match: { material: t.material, type: t.type, color, confidence: 'exact' }, fixed: true })
          }}
          onClose={() => setScanned(null)}
          onDone={(text, hex) => {
            setDone((d) => [{ key: Date.now(), text, hex }, ...d].slice(0, 30))
            setScanned(null)
          }}
        />
      )}
    </div>
  )
}

function ScanResult({
  scanned, catalog, items, teamId, who, onFix, onClose, onDone,
}: {
  scanned: Scanned
  catalog: Catalog
  items: Item[]
  teamId: string
  who: string
  onFix: (color: CatColor, full: string) => void
  onClose: () => void
  onDone: (text: string, hex: string) => void
}) {
  const { tag, match } = scanned
  const spool = useSpool(teamId, tag.trayUid)
  const [fixing, setFixing] = useState(!match)
  const [pool, setPool] = useState<Pool | null>(null)

  const full = match?.type.full ?? tag.detailedType ?? 'Unknown'
  const colorName = match?.color.name ?? 'Unknown colour'
  const hex = match?.color.hex ?? tag.colorHex
  const stockOf = (p: Pool) => items.find((i) => i.id === itemId(p, BAMBU, full, colorName))
  const inStock = spool?.status === 'in'

  // Default stock: where this spool was put, else where this colour already is, else Peppercase.
  const defaultPool: Pool = spool?.pool ?? (stockOf('personal') && !stockOf('business') ? 'personal' : 'business')
  const p = pool ?? defaultPool
  const have = stockOf(p)?.qty ?? 0

  function add() {
    if (!match) return
    const existing = stockOf(p)
    addStock(teamId, who, { pool: p, brand: BAMBU, material: full, color: colorName, colorHex: hex, qty: 1, minQty: null }, !existing, 'rfid')
    recordSpool(teamId, who, tag.trayUid, { itemId: itemId(p, BAMBU, full, colorName), pool: p, label: `${full} ${colorName}`, status: 'in' })
    onDone(`Added ${colorName} (${full}) to ${POOL_LABEL[p]}`, hex)
  }
  function remove() {
    const existing = stockOf(p)
    if (!existing || existing.qty === 0) return
    const alert = adjustQty(teamId, who, existing, -1, 'rfid')
    recordSpool(teamId, who, tag.trayUid, { itemId: existing.id, pool: p, label: `${full} ${colorName}`, status: 'out' })
    onDone(`Removed ${colorName} (${full}) from ${POOL_LABEL[p]}${alert ? ` – ${alert}` : ''}`, hex)
  }

  return (
    <Sheet title="Spool scanned" onClose={onClose} closeLabel="Cancel">
      <div className="confirm">
        <div className="detail-head">
          <Swatch hex={hex} hex2={match?.color.hex2 ?? tag.colorHex2} size={64} />
          <div>
            <div className="confirm-color">{colorName}</div>
            <div>{BAMBU} {full}</div>
            <div className="muted small">
              {[match?.color.code && `Code ${match.color.code}`, tag.weightGrams && `${tag.weightGrams} g`, tag.variantId].filter(Boolean).join(' · ')}
            </div>
          </div>
        </div>

        {match && match.confidence !== 'exact' && !scanned.fixed && (
          <p className="card notice small">Best guess from the tag’s colour – check it’s right.</p>
        )}

        {spool === undefined ? (
          <p className="muted small">Checking this spool…</p>
        ) : inStock ? (
          <p className="card notice ok-notice">
            This spool is already in <b>{POOL_LABEL[spool.pool]}</b> stock
            {spool.at ? ` (added ${fmtDate.format(spool.at.toDate())}${spool.by ? ` by ${spool.by.split('@')[0]}` : ''})` : ''}.
          </p>
        ) : spool?.status === 'out' ? (
          <p className="muted small">This spool was removed from stock earlier.</p>
        ) : (
          <p className="muted small">New spool – not scanned in before.</p>
        )}

        {!fixing && (
          <>
            <div className="stock-now">
              <div><span className="muted small">Peppercase</span><b>{stockOf('business')?.qty ?? 0}</b></div>
              <div><span className="muted small">Personal</span><b>{stockOf('personal')?.qty ?? 0}</b></div>
            </div>
            <div className="seg" role="radiogroup" aria-label="Which stock">
              {(['business', 'personal'] as Pool[]).map((x) => (
                <button key={x} role="radio" aria-checked={p === x} className={p === x ? 'on' : ''} onClick={() => setPool(x)}>
                  {POOL_LABEL[x]}
                </button>
              ))}
            </div>
            {inStock ? (
              <div className="action-row single">
                <button className="btn primary" disabled={have === 0} onClick={remove}>− Remove 1 (going into use)</button>
              </div>
            ) : (
              <div className="action-row">
                <button className="btn danger-outline" disabled={have === 0} onClick={remove}>− Remove 1</button>
                <button className="btn primary" disabled={!match} onClick={add}>＋ Add 1</button>
              </div>
            )}
            <button className="link center" onClick={() => setFixing(true)}>Wrong colour or type?</button>
          </>
        )}

        {fixing && <FixPicker catalog={catalog} current={match} onPick={(c, t) => { onFix(c, t); setFixing(false) }} onCancel={match ? () => setFixing(false) : undefined} />}
      </div>
    </Sheet>
  )
}

/** Pick the right Bambu line + colour; remembered for the team for this tag code + colour. */
function FixPicker({ catalog, current, onPick, onCancel }: { catalog: Catalog; current: TagMatch | null; onPick: (c: CatColor, full: string) => void; onCancel?: () => void }) {
  const lines: CatType[] = [...(catalog.get(BAMBU) ?? new Map<string, CatType[]>()).values()].flat()
  const [full, setFull] = useState(current?.type.full ?? lines[0]?.full ?? '')
  const line = lines.find((l) => l.full === full)
  return (
    <div className="form">
      <label>
        Bambu Lab type
        <select value={full} onChange={(e) => setFull(e.target.value)}>
          {lines.map((l) => <option key={l.full} value={l.full}>{l.full}</option>)}
        </select>
      </label>
      <div className="color-grid">
        {(line?.colors ?? []).map((c) => (
          <button key={c.name} className={'color-tile' + (current && current.color.name === c.name && current.type.full === full ? ' selected' : '')} onClick={() => onPick(c, full)}>
            <Swatch hex={c.hex} hex2={c.hex2} size={40} />
            <span className="tile-name">{c.name}</span>
          </button>
        ))}
      </div>
      <p className="muted small">Your choice is remembered for spools with this tag.</p>
      {onCancel && <button className="btn" onClick={onCancel}>Back</button>}
    </div>
  )
}
