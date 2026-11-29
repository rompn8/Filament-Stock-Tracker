import { useCallback, type ReactNode } from 'react'
import { useBackButton } from './native/back'

export function Swatch({ hex, hex2, size = 28 }: { hex: string | null; hex2?: string | null; size?: number }) {
  const bg = hex && hex2 ? `linear-gradient(135deg, ${hex} 50%, ${hex2} 50%)` : (hex ?? undefined)
  return <span className={'swatch' + (hex ? '' : ' none')} style={{ width: size, height: size, background: bg }} aria-hidden />
}

export function Sheet({ title, onClose, onBack, children, tall, closeLabel }: { title: string; onClose: () => void; onBack?: () => void; children: ReactNode; tall?: boolean; closeLabel?: string }) {
  // Android back button steps back inside the sheet, then closes it.
  useBackButton(useCallback(() => (onBack ? onBack() : onClose()), [onBack, onClose]))
  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div className={'sheet' + (tall ? ' tall' : '')} role="dialog" aria-label={title} onClick={(e) => e.stopPropagation()}>
        <header>
          {onBack ? (
            <button className="icon-btn" aria-label="Back" onClick={onBack}>
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M15 5l-7 7 7 7" /></svg>
            </button>
          ) : null}
          <h2 className="grow">{title}</h2>
          <button className="link" onClick={onClose}>{closeLabel ?? (onBack ? 'Cancel' : 'Done')}</button>
        </header>
        {children}
      </div>
    </div>
  )
}

export function Chevron() {
  return (
    <svg className="chev" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
      <path d="M9 5l7 7-7 7" />
    </svg>
  )
}
