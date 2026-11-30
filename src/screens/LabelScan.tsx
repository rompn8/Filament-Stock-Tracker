import { useEffect, useMemo, useRef, useState } from 'react'
import { addStock, adjustQty, itemId, saveTagFix } from '../data'
import type { Catalog, CatColor } from '../catalog'
import { identifyLabel, learnDocId, learnKeys, type LabelMatch, type LabelRead, type LearnedLabel } from '../native/labelMatch'
import { readLabelImage } from '../native/label'
import { CameraView } from './CameraView'
import { POOL_LABEL, type Item, type Pool } from '../types'
import { Sheet, Swatch } from '../components'
import { Confirm, PickerSheet } from './Picker'
import type { TagFix } from '../data'

/** "Label photo" mode of the Scan tab: photograph a box or spool label, then add or remove that filament. */
export function LabelScan({
  catalog, items, teamId, who, fixes, onDone,
}: {
  catalog: Catalog
  items: Item[]
  teamId: string
  who: string
  fixes: Record<string, TagFix>
  onDone: (text: string, hex: string) => void
}) {
  const [camera, setCamera] = useState(false)
  const [read, setRead] = useState<LabelRead | null>(null)

  const learned = useMemo(
    () => Object.fromEntries(Object.entries(fixes).filter(([k, f]) => k.startsWith('label_') && f.brand).map(([k, f]) => [k, f as LearnedLabel])),
    [fixes],
  )

  // Choosing "Label photo" opens the camera straight away (like the RFID reader being instantly ready).
  const started = useRef(false)
  useEffect(() => {
    if (started.current) return
    started.current = true
    setCamera(true)
  }, [])

  /** Photo taken: show the filament if identified, otherwise return a message for the Retry screen. */
  async function onCapture(jpeg: string): Promise<string | null> {
    let r: LabelRead
    try {
      r = await readLabelImage(jpeg)
    } catch (e) {
      return (e as Error).message
    }
    if (!r.text.trim() && !r.barcodes.length) return 'Couldn’t read the label – get closer, hold steady and avoid glare.'
    if (!identifyLabel(catalog, r, learned).length) return 'Couldn’t identify this filament – try including the barcode and the name/code.'
    setCamera(false)
    setRead(r)
    return null
  }

  return (
    <>
      <div className="scan-target">
        <div className="pulse camera" aria-hidden>
          <svg width="64" height="64" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
            <path d="M3 8.5A2.5 2.5 0 0 1 5.5 6h1.6l1.4-2h7l1.4 2h1.6A2.5 2.5 0 0 1 21 8.5v9A2.5 2.5 0 0 1 18.5 20h-13A2.5 2.5 0 0 1 3 17.5z" />
            <circle cx="12" cy="13" r="3.8" />
          </svg>
        </div>
        <button className="btn primary big-btn" onClick={() => setCamera(true)}>Photograph a label</button>
        <span className="muted small">
          Fill the photo with the label – the barcode and the printed name/code. Works on Bambu boxes (barcode, SKU or filament code) and
          spool stickers like Siddament’s.
        </span>
      </div>
      {camera && <CameraView onCapture={onCapture} onClose={() => setCamera(false)} />}
      {read && (
        <LabelResult
          read={read}
          catalog={catalog}
          learned={learned}
          items={items}
          teamId={teamId}
          who={who}
          onClose={() => setRead(null)}
          onDone={(t, h) => {
            setRead(null)
            onDone(t, h)
          }}
        />
      )}
    </>
  )
}

function LabelResult({
  read, catalog, learned, items, teamId, who, onClose, onDone,
}: {
  read: LabelRead
  catalog: Catalog
  learned: Record<string, LearnedLabel>
  items: Item[]
  teamId: string
  who: string
  onClose: () => void
  onDone: (text: string, hex: string) => void
}) {
  const matches = useMemo(() => identifyLabel(catalog, read, learned), [catalog, read, learned])
  const [chosen, setChosen] = useState<LabelMatch | null>(matches[0]?.confidence === 'exact' ? matches[0] : null)
  const [picking, setPicking] = useState(false)
  const [pool, setPool] = useState<Pool | null>(null)
  const [qty, setQty] = useState(1)

  // Remember this label's barcodes/codes → filament for the whole team (only when it wasn't already exact by code).
  function learn(brand: string, full: string, color: CatColor) {
    for (const key of learnKeys(read)) saveTagFix(teamId, who, learnDocId(key), { brand, full, color: color.name })
  }

  if (picking) {
    const guess = matches[0]
    return (
      <PickerSheet
        items={items}
        teamId={teamId}
        who={who}
        defaultPool="business"
        initialSearch={guess ? guess.color.name : ''}
        onClose={() => setPicking(false)}
        onChosen={learn}
        onDone={(msg) => onDone(msg, guess?.color.hex ?? '#888888')}
      />
    )
  }

  const textPreview = read.text.split('\n').map((l) => l.trim()).filter(Boolean).slice(0, 6).join(' · ')
  return (
    <Sheet title="Label scanned" onClose={onClose} closeLabel="Cancel">
      {!chosen ? (
        <div className="form">
          {matches.length ? (
            <>
              <p>Which one is it?</p>
              <ul className="pick-list">
                {matches.map((m) => (
                  <li key={m.brand + m.type.full + m.color.name}>
                    <button onClick={() => setChosen(m)}>
                      <Swatch hex={m.color.hex} hex2={m.color.hex2} size={30} />
                      <span className="grow">
                        <span className="pick-title">{m.color.name}</span>
                        <span className="muted small">{m.brand} {m.type.full}</span>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </>
          ) : (
            <p>Couldn’t match this label to a filament.</p>
          )}
          <button className="btn" onClick={() => setPicking(true)}>Something else…</button>
          <p className="muted small">Whatever you choose is remembered for this label’s barcode/code, so next time it’s instant.</p>
          {textPreview && <p className="muted tiny">Read: {textPreview}</p>}
        </div>
      ) : (
        <ChosenConfirm
          m={chosen}
          items={items}
          pool={pool}
          setPool={setPool}
          qty={qty}
          setQty={setQty}
          onBack={matches[0]?.confidence === 'exact' ? undefined : () => setChosen(null)}
          onOther={() => setPicking(true)}
          onAdd={(p) => {
            const existing = items.find((i) => i.id === itemId(p, chosen.brand, chosen.type.full, chosen.color.name))
            addStock(teamId, who, { pool: p, brand: chosen.brand, material: chosen.type.full, color: chosen.color.name, colorHex: chosen.color.hex, qty, minQty: null }, !existing, 'label')
            if (chosen.confidence !== 'exact' || chosen.via !== 'your earlier choice for this label') learn(chosen.brand, chosen.type.full, chosen.color)
            onDone(`Added ${qty} × ${chosen.color.name} (${chosen.type.full}) to ${POOL_LABEL[p]}`, chosen.color.hex)
          }}
          onRemove={(p) => {
            const existing = items.find((i) => i.id === itemId(p, chosen.brand, chosen.type.full, chosen.color.name))
            if (!existing) return
            const alert = adjustQty(teamId, who, existing, -qty, 'label')
            if (chosen.confidence !== 'exact' || chosen.via !== 'your earlier choice for this label') learn(chosen.brand, chosen.type.full, chosen.color)
            onDone(`Removed ${Math.min(qty, existing.qty)} × ${chosen.color.name} (${chosen.type.full}) from ${POOL_LABEL[p]}${alert ? ` – ${alert}` : ''}`, chosen.color.hex)
          }}
        />
      )}
    </Sheet>
  )
}

function ChosenConfirm({
  m, items, pool, setPool, qty, setQty, onBack, onOther, onAdd, onRemove,
}: {
  m: LabelMatch
  items: Item[]
  pool: Pool | null
  setPool: (p: Pool) => void
  qty: number
  setQty: (f: (q: number) => number) => void
  onBack?: () => void
  onOther: () => void
  onAdd: (p: Pool) => void
  onRemove: (p: Pool) => void
}) {
  const of = (p: Pool) => items.find((i) => i.id === itemId(p, m.brand, m.type.full, m.color.name))
  const p: Pool = pool ?? (of('personal') && !of('business') ? 'personal' : 'business')
  return (
    <>
      <p className="muted small">Identified by {m.via}.</p>
      <Confirm
        brand={m.brand}
        full={m.type.full}
        color={m.color}
        pool={p}
        setPool={setPool}
        qty={qty}
        setQty={setQty}
        business={of('business')}
        personal={of('personal')}
        onAdd={() => onAdd(p)}
        onRemove={() => onRemove(p)}
      />
      <button className="link center" onClick={onBack ?? onOther}>{onBack ? '← Not this one' : 'Wrong filament?'}</button>
    </>
  )
}
