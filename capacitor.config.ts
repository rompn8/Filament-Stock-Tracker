import type { CapacitorConfig } from '@capacitor/cli'

const config: CapacitorConfig = {
  appId: 'au.peppercase.filament',
  appName: 'Peppercase Filament',
  webDir: 'dist',
  android: {
    // Serve the bundled app from https://localhost (Firebase Auth allows localhost by default).
    // Keep everything offline-capable: no remote server URL.
  },
  plugins: {
    FirebaseAuthentication: {
      // Native Google sign-in; the resulting credential signs in the web Firebase SDK the app already uses.
      skipNativeAuth: true,
      providers: ['google.com'],
    },
  },
}

export default config
