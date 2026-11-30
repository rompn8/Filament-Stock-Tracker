import { useState, type FormEvent } from 'react'
import type { User } from 'firebase/auth'
import { signOutEverywhere } from '../native/signout'
import { addMember, createTeam, leaveTeam, makeOwner, removeMember, renameTeam } from '../data'
import { DeleteAccountSheet } from './DeleteAccount'
import type { Item, Team } from '../types'
import { ImportSheet } from './Import'

/** Shown when the signed-in user isn't in any team yet. */
export function TeamSetupScreen({ user }: { user: User }) {
  const [name, setName] = useState('Peppercase')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function submit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError(null)
    try {
      await createTeam(user, name)
    } catch (err) {
      setError((err as Error).message)
      setBusy(false)
    }
  }

  return (
    <div className="auth">
      <h1>Welcome</h1>
      <form className="card form" onSubmit={submit}>
        <h2>Start a new inventory</h2>
        <p className="muted">Do this once. You can then add your partner’s email so you share the same stock.</p>
        <label>
          Business / team name
          <input required maxLength={60} value={name} onChange={(e) => setName(e.target.value)} />
        </label>
        {error && <p className="error">{error}</p>}
        <button className="btn primary" disabled={busy}>Create inventory</button>
      </form>
      <div className="card form">
        <h2>Joining someone else’s?</h2>
        <p className="muted">
          Ask the owner to add <b>{user.email}</b> under <i>Team</i> in their app. It will appear here automatically.
        </p>
        <button className="link" onClick={() => void signOutEverywhere()}>Sign out</button>
      </div>
    </div>
  )
}

export function TeamScreen({ user, team, items, teams }: { user: User; team: Team; items: Item[]; teams: Team[] }) {
  const me = user.email!.toLowerCase()
  const isOwner = team.ownerEmail === me
  const [email, setEmail] = useState('')
  const [name, setName] = useState(team.name)
  const [msg, setMsg] = useState<string | null>(null)
  const [importing, setImporting] = useState(false)
  const [deleting, setDeleting] = useState(false)

  function invite(e: FormEvent) {
    e.preventDefault()
    const who = email.trim()
    // Not awaited: applies locally at once (and offline), syncs in the background.
    addMember(team.id, who).catch((err) => setMsg((err as Error).message))
    setMsg(`${who} can now create an account with this email and will see this inventory.`)
    setEmail('')
  }

  return (
    <div className="page">
      <section className="card form">
        <h2>Inventory</h2>
        {isOwner ? (
          <label>
            Name
            <input value={name} maxLength={60} onChange={(e) => setName(e.target.value)} onBlur={() => name.trim() && name !== team.name && renameTeam(team.id, name)} />
          </label>
        ) : (
          <p>{team.name}</p>
        )}
      </section>

      <section className="card form">
        <h2>People with access</h2>
        <ul className="members">
          {team.memberEmails.map((m) => (
            <li key={m}>
              <span>
                {m}
                {m === team.ownerEmail && <span className="tag">owner</span>}
                {m === user.email?.toLowerCase() && <span className="tag">you</span>}
              </span>
              {isOwner && m !== team.ownerEmail && (
                <span className="member-actions">
                  <button className="link" onClick={() => confirm(`Make ${m} the owner of ${team.name}? You'll stay a member but they'll manage who has access.`) && void makeOwner(team.id, m)}>Make owner</button>
                  <button className="link danger" onClick={() => confirm(`Remove ${m}?`) && removeMember(team.id, m)}>Remove</button>
                </span>
              )}
            </li>
          ))}
        </ul>
        {isOwner ? (
          <form onSubmit={invite} className="row">
            <input type="email" required placeholder="partner@email.com" value={email} onChange={(e) => setEmail(e.target.value)} />
            <button className="btn primary">Add</button>
          </form>
        ) : (
          <p className="muted">Only the owner can add or remove people.</p>
        )}
        {msg && <p className="muted">{msg}</p>}
        <p className="muted small">They create their own account with that email in the app, verify it, and they’re in.</p>
      </section>

      <section className="card form">
        <h2>Import from spreadsheet</h2>
        <p className="muted small">Set stock counts, minimums and orders from your inventory spreadsheet (.xlsx). You’ll see a preview first.</p>
        <button className="btn" onClick={() => setImporting(true)}>Import spreadsheet…</button>
      </section>
      {deleting && <DeleteAccountSheet user={user} teams={teams} onClose={() => setDeleting(false)} />}
      {importing && <ImportSheet items={items} teamId={team.id} who={user.email!.toLowerCase()} onClose={() => setImporting(false)} />}

      <section className="card form">
        <h2>Account</h2>
        <p>Signed in as <b>{user.email}</b></p>
        <button className="btn" onClick={() => void signOutEverywhere()}>Sign out</button>
        {!isOwner && (
          <button className="link danger" onClick={() => confirm(`Leave ${team.name}? You'll lose access to its stock until the owner adds you again.`) && void leaveTeam(team.id, me)}>
            Leave {team.name}
          </button>
        )}
        <button className="link danger" onClick={() => setDeleting(true)}>Delete my account…</button>
        <a className="link small" href="privacy.html" target="_blank" rel="noopener noreferrer">Privacy policy</a>
      </section>
      <p className="muted small center">Peppercase Filament · v1.0</p>
    </div>
  )
}
