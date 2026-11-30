import { useCallback, useEffect, useRef, useState } from 'react'
import { fakeCamera } from '../native/label'
import { useBackButton } from '../native/back'

/**
 * Full-screen in-app camera: live view, shutter, torch. No system camera app, so no "retry / OK" review step.
 * `onCapture` gets the photo (JPEG base64) and returns an error message to show with a Retry button, or null when done.
 */
export function CameraView({ onCapture, onClose }: { onCapture: (jpegBase64: string) => Promise<string | null>; onClose: () => void }) {
  const video = useRef<HTMLVideoElement>(null)
  const stream = useRef<MediaStream | null>(null)
  const [ready, setReady] = useState(fakeCamera)
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState<string | null>(null)
  const [frozen, setFrozen] = useState<string | null>(null)
  const [torch, setTorch] = useState<boolean | null>(null) // null = not supported
  const [camError, setCamError] = useState<string | null>(null)

  useBackButton(useCallback(() => onClose(), [onClose]))

  useEffect(() => {
    if (fakeCamera) return
    let cancelled = false
    navigator.mediaDevices
      ?.getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } } })
      .then((s) => {
        if (cancelled) return s.getTracks().forEach((t) => t.stop())
        stream.current = s
        if (video.current) {
          video.current.srcObject = s
          void video.current.play()
        }
        const caps = (s.getVideoTracks()[0]?.getCapabilities?.() ?? {}) as { torch?: boolean }
        if (caps.torch) setTorch(false)
        setReady(true)
      })
      .catch((e: Error) => setCamError(e.name === 'NotAllowedError' ? 'Camera access is off – allow it in the phone’s settings for this app.' : `Camera unavailable (${e.name}).`))
    return () => {
      cancelled = true
      stream.current?.getTracks().forEach((t) => t.stop())
    }
  }, [])

  async function toggleTorch() {
    const track = stream.current?.getVideoTracks()[0]
    if (!track || torch === null) return
    try {
      await track.applyConstraints({ advanced: [{ torch: !torch } as MediaTrackConstraintSet] })
      setTorch(!torch)
    } catch {
      setTorch(null)
    }
  }

  async function shoot() {
    if (busy) return
    setFailed(null)
    let b64 = ''
    const v = video.current
    if (!fakeCamera && v && v.videoWidth) {
      const scale = Math.min(1, 2000 / Math.max(v.videoWidth, v.videoHeight))
      const c = document.createElement('canvas')
      c.width = Math.round(v.videoWidth * scale)
      c.height = Math.round(v.videoHeight * scale)
      c.getContext('2d')!.drawImage(v, 0, 0, c.width, c.height)
      const url = c.toDataURL('image/jpeg', 0.92)
      setFrozen(url)
      b64 = url.slice(url.indexOf(',') + 1)
    }
    setBusy(true)
    try {
      const err = await onCapture(b64)
      if (err) setFailed(err)
    } finally {
      setBusy(false)
    }
  }

  function retry() {
    setFailed(null)
    setFrozen(null)
  }

  return (
    <div className="camera-view" role="dialog" aria-label="Camera">
      <video ref={video} playsInline muted autoPlay className={frozen ? 'hidden' : ''} />
      {frozen && <img src={frozen} alt="" />}
      <div className="cam-frame" aria-hidden />
      <div className="cam-top">
        <button className="cam-round" aria-label="Close camera" onClick={onClose}>✕</button>
        <span className="cam-hint">{camError ?? 'Fit the whole label in the frame'}</span>
        {torch !== null ? (
          <button className={'cam-round' + (torch ? ' on' : '')} aria-label={torch ? 'Torch off' : 'Torch on'} onClick={() => void toggleTorch()}>ϟ</button>
        ) : (
          <span className="cam-round placeholder" aria-hidden />
        )}
      </div>
      <div className="cam-bottom">
        {failed ? (
          <div className="cam-fail" role="alert">
            <b>{failed}</b>
            <button className="btn primary big-btn" onClick={retry}>Retry</button>
          </div>
        ) : busy ? (
          <div className="cam-fail"><b>Reading label…</b></div>
        ) : (
          <button className="shutter" aria-label="Take photo" disabled={!ready} onClick={() => void shoot()} />
        )}
      </div>
    </div>
  )
}
