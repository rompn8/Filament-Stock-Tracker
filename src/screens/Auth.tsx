import { useState, type FormEvent } from 'react'
import {
  GoogleAuthProvider,
  createUserWithEmailAndPassword,
  signInWithPopup,
  signInWithRedirect,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  type User,
} from 'firebase/auth'
import { auth } from '../firebase'
import { signOutEverywhere } from '../native/signout'
import { FirebaseAuthentication } from '@capacitor-firebase/authentication'
import { signInWithCredential } from 'firebase/auth'
import { isNativeApp } from '../native/nfc'
import { desktop } from '../native/desktop'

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
    'auth/account-exists-with-different-credential': 'That email already has a password account – sign in with email and password.',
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

  async function google() {
    setError(null)
    if (desktop) {
      // Windows app: Google sign-in happens in the normal browser, which hands back a token.
      setInfo('Finish signing in with Google in your browser…')
      try {
        const idToken = await desktop.googleSignIn()
        await signInWithCredential(auth, GoogleAuthProvider.credential(idToken))
      } catch (err) {
        setError((err as Error).message.replace(/^Error invoking remote method '[^']+': (Error: )?/, ''))
      } finally {
        setInfo(null)
      }
      return
    }
    if (isNativeApp) {
      // Google blocks its sign-in page inside apps, so use Android's own Google sign-in and hand the result to Firebase.
      try {
        const r = await FirebaseAuthentication.signInWithGoogle()
        const idToken = r.credential?.idToken
        if (!idToken) throw new Error('Google sign-in was cancelled.')
        await signInWithCredential(auth, GoogleAuthProvider.credential(idToken))
      } catch (err) {
        const msg = (err as Error).message ?? ''
        if (/cancel/i.test(msg)) return
        // [16] / [10] / DEVELOPER_ERROR: Google doesn't recognise this app yet – its SHA-1 fingerprint isn't registered in Firebase.
        if (/\[1[06]\]|reauth|developer/i.test(msg))
          setError('Google sign-in isn’t set up for this app yet (its fingerprint isn’t registered in Firebase). Use email for now.')
        else setError(friendly(err))
      }
      return
    }
    const provider = new GoogleAuthProvider()
    provider.setCustomParameters({ prompt: 'select_account' })
    try {
      await signInWithPopup(auth, provider)
    } catch (err) {
      const code = (err as { code?: string }).code
      if (code === 'auth/popup-blocked') await signInWithRedirect(auth, provider)
      else if (code !== 'auth/popup-closed-by-user' && code !== 'auth/cancelled-popup-request') setError(friendly(err))
    }
  }

  return (
    <div className="auth">
      <div className="brand-mark" aria-hidden>
        <SpoolIcon />
      </div>
      <h1>Peppercase Filament</h1>
      <p className="muted">Spool stock for the workshop</p>

      {mode === 'signin' && (
        <>
          <button className="btn google" onClick={google}>
            <GoogleIcon /> Continue with Google
          </button>
          <div className="divider"><span>or use email</span></div>
        </>
      )}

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
        <button className="link" onClick={() => void signOutEverywhere()}>Use a different account</button>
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

function GoogleIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 48 48" aria-hidden>
      <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" />
      <path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
      <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-7.9l-6.5 5C9.5 39.6 16.2 44 24 44z" />
      <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
    </svg>
  )
}
