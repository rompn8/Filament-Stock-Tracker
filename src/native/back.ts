// Android back button: closes the top-most sheet instead of leaving the app.
import { App } from '@capacitor/app'
import { useEffect } from 'react'
import { isNativeApp } from './nfc'

const handlers: (() => void)[] = []

if (isNativeApp) {
  void App.addListener('backButton', () => {
    const top = handlers[handlers.length - 1]
    if (top) top()
    else void App.minimizeApp()
  })
}

/** While mounted, the back button calls `onBack` (latest registered wins). */
export function useBackButton(onBack: () => void) {
  useEffect(() => {
    handlers.push(onBack)
    return () => {
      const i = handlers.lastIndexOf(onBack)
      if (i >= 0) handlers.splice(i, 1)
    }
  }, [onBack])
}
