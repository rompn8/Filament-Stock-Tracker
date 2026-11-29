import { useLog } from '../data'
import { POOL_LABEL } from '../types'
import { Swatch } from '../components'

const fmt = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })

export function HistoryScreen({ teamId }: { teamId: string }) {
  const log = useLog(teamId)
  if (!log) return <div className="page"><p className="muted">Loading…</p></div>
  return (
    <div className="page">
      {log.length === 0 && <div className="empty"><p>No changes yet.</p></div>}
      <ul className="log">
        {log.map((e) => (
          <li key={e.id}>
            <Swatch hex={e.colorHex} size={22} />
            <div className="grow">
              <div>{e.label}</div>
              <div className="muted small">
                {POOL_LABEL[e.pool]} · {e.by.split('@')[0]} · {e.at ? fmt.format(e.at.toDate()) : 'just now'}
              </div>
            </div>
            <span className={'delta ' + (e.delta > 0 ? 'plus' : 'minus')}>{e.delta > 0 ? `+${e.delta}` : e.delta}</span>
          </li>
        ))}
      </ul>
    </div>
  )
}
