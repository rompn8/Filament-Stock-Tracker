import { useState } from 'react'
import type { User } from 'firebase/auth'
import { firebaseConfigured } from './firebase'
import { useAuthUser, useItems, useTeams } from './data'
import type { Team } from './types'
import { AuthScreen, SpoolIcon, VerifyEmailScreen } from './screens/Auth'
import { TeamScreen, TeamSetupScreen } from './screens/Team'
import { StockScreen } from './screens/Stock'
import { HistoryScreen } from './screens/History'
import { ScanScreen } from './screens/Scan'
import { hasScanner } from './native/nfc'

export default function App() {
  const user = useAuthUser()
  if (!firebaseConfigured)
    return (
      <div className="auth">
        <h1>Not connected yet</h1>
        <p className="card">This build has no Firebase settings. Add them to <code>.env.local</code> and rebuild.</p>
      </div>
    )
  if (user === undefined) return <Splash />
  if (!user) return <AuthScreen />
  if (!user.emailVerified) return <VerifyEmailScreen user={user} />
  return <Signed user={user} />
}

function Splash() {
  return (
    <div className="splash">
      <SpoolIcon size={56} />
    </div>
  )
}

function Signed({ user }: { user: User }) {
  const { teams, error } = useTeams(user.email)
  if (error) return <div className="auth"><p className="error">Couldn’t load your inventory: {error}</p></div>
  if (!teams) return <Splash />
  if (teams.length === 0) return <TeamSetupScreen user={user} />
  return <Main user={user} team={teams[0]} />
}

type Tab = 'stock' | 'scan' | 'history' | 'team'

function Main({ user, team }: { user: User; team: Team }) {
  const [tab, setTab] = useState<Tab>('stock')
  const items = useItems(team.id)
  const who = user.email!.toLowerCase()
  return (
    <div className="shell">
      <header className="topbar">
        <SpoolIcon size={26} />
        <h1>{tab === 'stock' ? team.name : tab === 'scan' ? 'Scan spools' : tab === 'history' ? 'History' : 'Team'}</h1>
      </header>
      <main>
        {tab === 'stock' && (items ? <StockScreen items={items} teamId={team.id} who={who} /> : <p className="page muted">Loading…</p>)}
        {tab === 'scan' && (items ? <ScanScreen items={items} teamId={team.id} who={who} /> : <p className="page muted">Loading…</p>)}
        {tab === 'history' && <HistoryScreen teamId={team.id} />}
        {tab === 'team' && <TeamScreen user={user} team={team} />}
      </main>
      <nav className="tabbar">
        <TabButton id="stock" tab={tab} setTab={setTab} label="Stock" icon={<path d="M4 6h16M4 12h16M4 18h16" />} />
 {hasScanner && (
          <TabButton id="scan" tab={tab} setTab={setTab} label="Scan" icon={<><path d="M4 8V5a1 1 0 0 1 1-1h3M16 4h3a1 1 0 0 1 1 1v3M20 16v3a1 1 0 0 1-1 1h-3M8 20H5a1 1 0 0 1-1-1v-3" /><circle cx="12" cy="12" r="3.5" /></>} />
        )}
        <TabButton id="history" tab={tab} setTab={setTab} label="History" icon={<><circle cx="12" cy="12" r="8" /><path d="M12 8v4l3 2" /></>} />
        <TabButton id="team" tab={tab} setTab={setTab} label="Team" icon={<><circle cx="9" cy="9" r="3.2" /><path d="M3.5 19c.8-3 3-4.5 5.5-4.5s4.7 1.5 5.5 4.5" /><circle cx="17" cy="9.5" r="2.5" /><path d="M16 14.6c2.3 0 4 1.3 4.6 3.9" /></>} />
      </nav>
    </div>
  )
}

function TabButton({ id, tab, setTab, label, icon }: { id: Tab; tab: Tab; setTab: (t: Tab) => void; label: string; icon: React.ReactNode }) {
  return (
    <button className={tab === id ? 'on' : ''} aria-current={tab === id} onClick={() => setTab(id)}>
      <span aria-hidden className="tab-icon"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">{icon}</svg></span>
      {label}
    </button>
  )
}
