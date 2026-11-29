import { signOut } from 'firebase/auth'
import { FirebaseAuthentication } from '@capacitor-firebase/authentication'
import { auth } from '../firebase'
import { isNativeApp } from './nfc'

/** Signs out of Firebase and, in the Android app, of the phone's Google sign-in (so the account picker shows next time). */
export async function signOutEverywhere() {
  if (isNativeApp) await FirebaseAuthentication.signOut().catch(() => {})
  await signOut(auth)
}
