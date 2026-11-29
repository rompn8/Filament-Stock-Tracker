import { Browser } from '@capacitor/browser'
import { isNativeApp } from './nfc'

/** Opens a web page in a new tab: browser tab on the web, the system browser on Windows, an in-app browser tab on Android. */
export function openInNewTab(url: string) {
  if (isNativeApp) void Browser.open({ url })
  else window.open(url, '_blank', 'noopener,noreferrer')
}
