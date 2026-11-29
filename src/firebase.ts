import { initializeApp } from 'firebase/app'
import { connectAuthEmulator, getAuth } from 'firebase/auth'
import {
  connectFirestoreEmulator,
  initializeFirestore,
  persistentLocalCache,
  persistentMultipleTabManager,
} from 'firebase/firestore'

// Firebase web config is not secret: access is controlled by Firebase Auth + firestore.rules.
// Fill these in via a .env.local file (see .env.example) or your CI secrets.
const env = import.meta.env
const useEmulators = env.VITE_USE_EMULATORS === '1'

const config = useEmulators
  ? { apiKey: 'demo-key', authDomain: 'localhost', projectId: 'demo-peppercase', appId: 'demo' }
  : {
      apiKey: env.VITE_FB_API_KEY,
      authDomain: env.VITE_FB_AUTH_DOMAIN,
      projectId: env.VITE_FB_PROJECT_ID,
      storageBucket: env.VITE_FB_STORAGE_BUCKET,
      messagingSenderId: env.VITE_FB_MESSAGING_SENDER_ID,
      appId: env.VITE_FB_APP_ID,
    }

export const firebaseConfigured = Boolean(config.apiKey && config.projectId)

export const app = initializeApp(firebaseConfigured ? config : { apiKey: 'missing', projectId: 'missing', appId: 'missing' })
export const auth = getAuth(app)
// Offline cache: the app keeps working in the workshop with poor signal and syncs later.
export const db = initializeFirestore(app, {
  localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }),
})

if (useEmulators) {
  const host = env.VITE_EMULATOR_HOST || location.hostname
  connectAuthEmulator(auth, `http://${host}:9099`, { disableWarnings: true })
  connectFirestoreEmulator(db, host, 8080)
}
