import { useEffect, useRef, useState } from 'react'
import { createEngine } from './engine/index.js'

const ERR = {
  NotAllowedError: 'The camera is blocked. Click the camera icon in the address bar, allow access, then try again.',
  NotFoundError: 'No camera found. Plug one in, or run the simulation.',
  NotReadableError: 'Another app is using the camera. Close it, then try again.',
  Insecure: 'The camera only works on https or localhost.',
  NoWebGL: 'This browser has no WebGL2. Open Sixfold in a current version of Chrome or Edge.',
}

export default function App() {
  const canvas = useRef(null), video = useRef(null), engine = useRef(null)
  const [mode, setMode] = useState('attract')
  const [status, setStatus] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [muted, setMuted] = useState(false)
  const [recording, setRecording] = useState(false)
  const [idle, setIdle] = useState(false)

  useEffect(() => {
    try {
      engine.current = createEngine(canvas.current, video.current, { onStatus: setStatus, onRecord: setRecording })
      engine.current.ready.catch(() => setError('The scan data did not load. Check your connection, then reload.'))
    } catch (e) { console.error(e); setError(ERR[e.name] ?? ERR.NoWebGL) }
    return () => engine.current?.dispose()
  }, [])

  useEffect(() => {
    if (mode !== 'live') return
    let t
    const wake = () => { setIdle(false); clearTimeout(t); t = setTimeout(() => setIdle(true), 4000) }
    const ev = ['pointermove', 'keydown', 'pointerdown', 'focusin']
    ev.forEach(e => addEventListener(e, wake)); wake()
    return () => { clearTimeout(t); ev.forEach(e => removeEventListener(e, wake)) }
  }, [mode])

  const start = async kind => {
    setBusy(true); setError('')
    try { await engine.current.start(kind); setMode(kind) }
    catch (e) { console.error(e); setError(ERR[e.name] ?? 'Something did not load. Check your connection, then try again.') }
    setStatus(''); setBusy(false)
  }
  const press = fn => e => { e.currentTarget.blur(); fn() }

  return (
    <div className={idle ? 'idle' : ''}>
      <canvas ref={canvas} className={'view' + (mode === 'attract' ? ' cover' : '')} aria-label="Live scanner view" />
      <video ref={video} playsInline muted />
      {mode === 'attract' ? (
        <main className="intro">
          <h1>Sixfold</h1>
          <p>Step in front of the camera. It finds you, rebuilds you out of light, and goes down to the bone.</p>
          <div className="row">
            <button className="go" disabled={busy} onClick={() => start('live')}>Scan me</button>
            <button className="alt" disabled={busy} onClick={() => start('demo')}>Run the simulation</button>
          </div>
          <p className="fine" role="status">{status}</p>
          {error && <p className="err" role="alert">{error}</p>}
          <p className="fine">The skeleton and brain are reference anatomy fitted to your body, not an image of your own insides. Nothing here is medical advice.</p>
          <p className="fine">Video is processed on your device. In Chrome, voice commands send audio to Google's speech service.</p>
        </main>
      ) : (
        <div className="bar">
          <button onClick={press(() => engine.current.scan())}>Scan again</button>
          <button onClick={press(() => { engine.current.mute(!muted); setMuted(!muted) })}>{muted ? 'Sound off' : 'Sound on'}</button>
          <button aria-pressed={recording} onClick={press(() => engine.current.record())}>{recording ? 'Stop and save (R)' : 'Record (R)'}</button>
        </div>
      )}
    </div>
  )
}
