import { useState } from 'react'
import { GoogleAuthProvider, signInWithPopup, signOut } from 'firebase/auth'
import { auth } from '../firebase'
import { SpoolIcon } from './Auth'

/**
 * Opened in the normal browser by the Windows app (?desktop-login=<port>&state=<random>): signs in with Google here,
 * then hands the Google ID token back to the app on http://127.0.0.1:<port>.
 */
export function DesktopLogin({ port, state }: { port: number; state: string }) {
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  async function go() {
    setBusy(true)
    setError(null)
    const wasSignedIn = !!auth.currentUser
    try {
      const provider = new GoogleAuthProvider()
      provider.setCustomParameters({ prompt: 'select_account' })
      const result = await signInWithPopup(auth, provider)
      const idToken = GoogleAuthProvider.credentialFromResult(result)?.idToken
      if (!idToken) throw new Error('Google didn’t return a sign-in token.')
      if (!wasSignedIn) await signOut(auth) // only the desktop app should end up signed in
      const back = new URL(`http://127.0.0.1:${port}/callback`)
      back.searchParams.set('state', state)
      back.searchParams.set('id_token', idToken)
      location.href = back.toString()
    } catch (e) {
      const code = (e as { code?: string }).code
      if (code !== 'auth/popup-closed-by-user' && code !== 'auth/cancelled-popup-request') setError((e as Error).message)
      setBusy(false)
    }
  }

  return (
    <div className="auth">
      <div className="brand-mark" aria-hidden><SpoolIcon /></div>
      <h1>Sign in to the Windows app</h1>
      <p className="muted">Peppercase Filament for Windows asked to sign in with Google.</p>
      <button className="btn primary" disabled={busy} onClick={() => void go()}>{busy ? 'Signing in…' : 'Continue with Google'}</button>
      {error && <p className="error">{error}</p>}
      <p className="muted small">After signing in you’ll be sent back to the app. If you didn’t start this from the app, close this tab.</p>
    </div>
  )
}
