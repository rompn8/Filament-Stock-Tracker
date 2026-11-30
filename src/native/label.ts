import { registerPlugin } from '@capacitor/core'
import { Camera } from '@capacitor/camera'
import type { LabelRead } from './labelMatch'

interface LabelReaderPlugin {
  read(options: { path: string }): Promise<LabelRead>
}
const LabelReader = registerPlugin<LabelReaderPlugin>('LabelReader')

// Development-only stand-in for browser tests (?fakenfc): window.__fakeLabel({ barcodes, text }) answers the next photo.
const fake = import.meta.env.DEV && typeof location !== 'undefined' && new URLSearchParams(location.search).has('fakenfc')
let fakeNext: LabelRead | null = null
if (fake) (window as unknown as Record<string, unknown>).__fakeLabel = (r: LabelRead) => void (fakeNext = r)

/** Opens the camera, then reads barcodes + text from the photo on the phone. Resolves null if cancelled. */
export async function photographLabel(): Promise<LabelRead | null> {
  if (fake) {
    const r = fakeNext
    fakeNext = null
    return r
  }
  let uri: string | undefined
  try {
    const photo = await Camera.takePhoto({ quality: 90, targetWidth: 2400, correctOrientation: true, saveToGallery: false })
    uri = photo.uri
  } catch (e) {
    if (/cancel/i.test((e as Error).message ?? '')) return null
    throw e
  }
  if (!uri) return null
  return LabelReader.read({ path: uri })
}
