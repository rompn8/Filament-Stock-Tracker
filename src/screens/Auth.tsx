import { useState, type FormEvent } from 'react'
import {
  createUserWithEmailAndPassword,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signOut,
  type User,
} from 'firebase/auth'
import { auth } from '../firebase'

const friendly = (e: unknown) => {
  const code = (e as { code?: string })?.code ?? ''
  const map: Record<string, string> = {
    'auth/invalid-credential': 'Email or password is incorrect.',
    'auth/wrong-password': 'Email or password is incorrect.',
    'auth/user-not-found': 'No account with that email.',
    'auth/email-already-in-use': 'An account with that email already exists – sign in instead.',
    'auth/weak-password': 'Password must be at least 6 characters.',
    'auth/invalid-email': 'That email address doesn’t look right.',
    'auth/too-many-requests': 'Too many attempts. Wait a minute and try again.',
    'auth/network-request-failed': 'No internet connection.',
  }
  return map[code] ?? (e as Error)?.message ?? 'Something went wrong.'
}

export function AuthScreen() {
  const [mode, setMode] = useState<'signin' | 'signup' | 'reset'>('signin')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [info, setInfo] = useState<string | null>(null)

  async function submit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError(null)
    setInfo(null)
    try {
      if (mode === 'signin') await signInWithEmailAndPassword(auth, email.trim(), password)
      else if (mode === 'signup') {
        const cred = await createUserWithEmailAndPassword(auth, email.trim(), password)
        await sendEmailVerification(cred.user)
      } else {
        await sendPasswordResetEmail(auth, email.trim())
        setInfo('Password reset email sent. Check your inbox (and spam).')
      }
    } catch (err) {
      setError(friendly(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="auth">
      <div className="brand-mark" aria-hidden>
        <SpoolIcon />
      </div>
      <h1>Peppercase Filament</h1>
      <p className="muted">Spool stock for the workshop</p>

      <form className="card form" onSubmit={submit}>
        <h2>{mode === 'signin' ? 'Sign in' : mode === 'signup' ? 'Create account' : 'Reset password'}</h2>
        <label>
          Email
          <input type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
        </label>
        {mode !== 'reset' && (
          <label>
            Password
            <input
              type="password"
              autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
              required
              minLength={6}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </label>
        )}
        {error && <p className="error" role="alert">{error}</p>}
        {info && <p className="ok">{info}</p>}
        <button className="btn primary" disabled={busy}>
          {busy ? 'Please wait…' : mode === 'signin' ? 'Sign in' : mode === 'signup' ? 'Create account' : 'Send reset email'}
        </button>
      </form>

      <div className="auth-links">
        {mode !== 'signin' && <button className="link" onClick={() => setMode('signin')}>Back to sign in</button>}
        {mode === 'signin' && (
          <>
            <button className="link" onClick={() => setMode('signup')}>Create an account</button>
            <button className="link" onClick={() => setMode('reset')}>Forgot password?</button>
          </>
        )}
      </div>
    </div>
  )
}

export function VerifyEmailScreen({ user }: { user: User }) {
  const [msg, setMsg] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  async function check() {
    setBusy(true)
    await user.reload()
    if (user.emailVerified) {
      await user.getIdToken(true) // refresh token so the database sees the verified flag
      location.reload()
    } else setMsg('Not verified yet – open the link in the email first.')
    setBusy(false)
  }
  async function resend() {
    try {
      await sendEmailVerification(user)
      setMsg('Sent again. Check your inbox and spam folder.')
    } catch (e) {
      setMsg(friendly(e))
    }
  }

  return (
    <div className="auth">
      <h1>Verify your email</h1>
      <div className="card form">
        <p>
          We sent a link to <b>{user.email}</b>. Open it, then tap the button below.
        </p>
        {msg && <p className="muted">{msg}</p>}
        <button className="btn primary" onClick={check} disabled={busy}>I’ve verified my email</button>
        <button className="btn" onClick={resend}>Resend email</button>
        <button className="link" onClick={() => signOut(auth)}>Use a different account</button>
      </div>
    </div>
  )
}

export function SpoolIcon({ size = 44 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" fill="none" aria-hidden>
      <circle cx="24" cy="24" r="21" stroke="currentColor" strokeWidth="3" />
      <circle cx="24" cy="24" r="14" fill="currentColor" opacity=".25" />
      <circle cx="24" cy="24" r="14" stroke="currentColor" strokeWidth="2" strokeDasharray="3 3" />
      <circle cx="24" cy="24" r="5" stroke="currentColor" strokeWidth="3" />
    </svg>
  )
}
