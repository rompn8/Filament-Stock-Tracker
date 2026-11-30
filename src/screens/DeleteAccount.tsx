import { useState } from 'react'
import {
  EmailAuthProvider,
  GoogleAuthProvider,
  deleteUser,
  reauthenticateWithCredential,
  reauthenticateWithPopup,
  type User,
} from 'firebase/auth'
import { FirebaseAuthentication } from '@capacitor-firebase/authentication'
import { deleteTeamCompletely, leaveTeam } from '../data'
import { isNativeApp } from '../native/nfc'
import { desktop } from '../native/desktop'
import { signOutEverywhere } from '../native/signout'
import type { Team } from '../types'
import { Sheet } from '../components'

/** Permanently deletes the signed-in account (Google Play's account-deletion requirement). */
export function DeleteAccountSheet({ user, teams, onClose }: { user: User; teams: Team[]; onClose: () => void }) {
  const me = user.email!.toLowerCase()
  const usesPassword = user.providerData.some((p) => p.providerId === 'password')
  const usesGoogle = user.providerData.some((p) => p.providerId === 'google.com')
  const blocking = teams.filter((t) => t.ownerEmail === me && t.memberEmails.length > 1)
  const [password, setPassword] = useState('')
  const [typed, setTyped] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function confirmIdentity() {
    if (usesPassword && password) {
      await reauthenticateWithCredential(user, EmailAuthProvider.credential(user.email!, password))
    } else if (usesGoogle) {
      if (isNativeApp) {
        const r = await FirebaseAuthentication.signInWithGoogle()
        if (!r.credential?.idToken) throw new Error('Google sign-in was cancelled.')
        await reauthenticateWithCredential(user, GoogleAuthProvider.credential(r.credential.idToken))
      } else if (desktop) {
        await reauthenticateWithCredential(user, GoogleAuthProvider.credential(await desktop.googleSignIn()))
      } else {
        await reauthenticateWithPopup(user, new GoogleAuthProvider())
      }
    } else {
      throw new Error('Enter your password to confirm.')
    }
  }

  async function run() {
    setBusy(true)
    setError(null)
    try {
      await confirmIdentity() // Firebase needs a fresh sign-in before deleting an account
      for (const t of teams) {
        if (t.ownerEmail === me) await deleteTeamCompletely(t.id) // only when you're the sole member (checked above)
        else await leaveTeam(t.id, me)
      }
      await deleteUser(user)
      await signOutEverywhere().catch(() => {})
    } catch (e) {
      const code = (e as { code?: string }).code ?? ''
      setError(
        code === 'auth/wrong-password' || code === 'auth/invalid-credential'
          ? 'That password isn’t right.'
          : code === 'auth/user-mismatch'
            ? 'That’s a different Google account – choose the one you’re signed in with.'
            : (e as Error).message,
      )
      setBusy(false)
    }
  }

  return (
    <Sheet title="Delete my account" onClose={onClose} closeLabel="Cancel">
      {blocking.length ? (
        <div className="form">
          <p>
            You own <b>{blocking.map((t) => t.name).join(', ')}</b>, which other people use. Make one of them the owner first (Team → <b>Make owner</b>
            next to their email), then delete your account.
          </p>
          <button className="btn" onClick={onClose}>OK</button>
        </div>
      ) : (
        <div className="form">
          <p>This permanently deletes your sign-in. It can’t be undone.</p>
          <ul className="steps small">
            {teams.map((t) =>
              t.ownerEmail === me ? (
                <li key={t.id}>Your inventory <b>{t.name}</b> (stock, history, scans) is deleted too – you’re its only member.</li>
              ) : (
                <li key={t.id}>You leave <b>{t.name}</b>; its stock and history stay with the team.</li>
              ),
            )}
          </ul>
          {usesPassword && (
            <label>
              Your password
              <input type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
            </label>
          )}
          {!usesPassword && usesGoogle && <p className="muted small">You’ll confirm with Google first.</p>}
          <label>
            Type DELETE to confirm
            <input value={typed} onChange={(e) => setTyped(e.target.value)} autoCapitalize="characters" />
          </label>
          {error && <p className="error">{error}</p>}
          <button className="btn danger-solid" disabled={busy || typed.trim().toUpperCase() !== 'DELETE' || (usesPassword && !password && !usesGoogle)} onClick={() => void run()}>
            {busy ? 'Deleting…' : 'Delete my account permanently'}
          </button>
        </div>
      )}
    </Sheet>
  )
}
