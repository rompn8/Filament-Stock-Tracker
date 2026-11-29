// Runs in the app page with no Node access; exposes only what the web app needs from the desktop shell.
const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('peppercaseDesktop', {
  isDesktop: true,
  /** Opens Google sign-in in the system browser; resolves with a Google ID token for Firebase. */
  googleSignIn: () => ipcRenderer.invoke('google-sign-in'),
})
