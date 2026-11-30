import { registerPlugin } from '@capacitor/core'
import type { LabelRead } from './labelMatch'

interface LabelReaderPlugin {
  read(options: { path: string }): Promise<LabelRead>
  readImage(options: { base64: string }): Promise<LabelRead>
}
const LabelReader = registerPlugin<LabelReaderPlugin>('LabelReader')

// Development-only stand-in for browser tests (?fakenfc): window.__fakeLabel({ barcodes, text }) answers the next photo.
export const fakeCamera = import.meta.env.DEV && typeof location !== 'undefined' && new URLSearchParams(location.search).has('fakenfc')
let fakeNext: LabelRead | null = null
if (fakeCamera) (window as unknown as Record<string, unknown>).__fakeLabel = (r: LabelRead) => void (fakeNext = r)

/** Reads barcodes + text from a JPEG (base64, no data: prefix) on the phone with Google ML Kit. */
export async function readLabelImage(base64: string): Promise<LabelRead> {
  if (fakeCamera) {
    const r = fakeNext ?? { barcodes: [], text: '' }
    fakeNext = null
    return r
  }
  return LabelReader.readImage({ base64 })
}
