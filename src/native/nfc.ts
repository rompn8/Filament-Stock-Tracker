import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core'

export const isNativeApp = Capacitor.isNativePlatform()

export interface NfcStatus {
  nfc: boolean
  enabled: boolean
  /** false on phones whose NFC chip can't read MIFARE Classic (Bambu tags) */
  mifareClassic: boolean
}

type TagEvent = { uid: string; techs?: string; blocks: Record<string, string> }
type ErrorEvent = { code: string; message: string; uid?: string; techs?: string }
type SeenEvent = { uid: string; techs: string }

interface BambuNfcPlugin {
  status(): Promise<NfcStatus>
  openNfcSettings(): Promise<void>
  startScan(): Promise<void>
  stopScan(): Promise<void>
  addListener(event: 'tag', fn: (e: TagEvent) => void): Promise<PluginListenerHandle>
  addListener(event: 'scanError', fn: (e: ErrorEvent) => void): Promise<PluginListenerHandle>
  addListener(event: 'tagSeen', fn: (e: SeenEvent) => void): Promise<PluginListenerHandle>
}

// Development-only stand-in so the scan flow can be tested in a browser: open the dev server with ?fakenfc and call
// window.__fakeScan(blocks) / window.__fakeScanError(message).
const fake = import.meta.env.DEV && typeof location !== 'undefined' && new URLSearchParams(location.search).has('fakenfc')

function fakePlugin(): BambuNfcPlugin {
  const listeners: Record<string, ((e: never) => void)[]> = { tag: [], scanError: [], tagSeen: [] }
  let scanning = false
  const w = window as unknown as Record<string, unknown>
  w.__fakeScan = (blocks: Record<string, string>) => {
    if (!scanning) return
    listeners.tagSeen.forEach((f) => f({ uid: (blocks[0] ?? '').slice(0, 8), techs: 'NfcA, MifareClassic' } as never))
    listeners.tag.forEach((f) => f({ uid: 'FAKE', blocks } as never))
  }
  w.__fakeScanError = (message: string) => scanning && listeners.scanError.forEach((f) => f({ code: 'x', message } as never))
  return {
    status: async () => ({ nfc: true, enabled: true, mifareClassic: true }),
    openNfcSettings: async () => {},
    startScan: async () => void (scanning = true),
    stopScan: async () => void (scanning = false),
    addListener: async (event: string, fn: (e: never) => void) => {
      listeners[event].push(fn)
      return { remove: async () => void listeners[event].splice(listeners[event].indexOf(fn), 1) }
    },
  } as BambuNfcPlugin
}

/** Native NFC reader (Android app only; see android/app/src/main/java/.../BambuNfcPlugin.java). */
export const BambuNfc: BambuNfcPlugin = fake ? fakePlugin() : registerPlugin<BambuNfcPlugin>('BambuNfc')

/** Show the Scan tab: in the Android app (or the dev fake). */
export const hasScanner = isNativeApp || fake
