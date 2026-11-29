// Bridge to the Windows desktop shell (desktop/preload.cjs). Undefined in browsers and the Android app.
interface DesktopBridge {
  isDesktop: true
  googleSignIn(): Promise<string>
}
export const desktop: DesktopBridge | undefined = (window as unknown as { peppercaseDesktop?: DesktopBridge }).peppercaseDesktop
