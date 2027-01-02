import { newAlbum } from './album'
import { ChatDialog } from './ChatInteraction'
import LensPreview from './MediaEditor'
import { useEffect, useRef, useState } from 'react'

import Icon from './Icon'
import './ChatMediaControls.css'

const LIMITS = {
  image: 10,
  audio: 10,
  video: 25
}

const TITLES = {
  image: 'Photo',
  audio: 'Voice message',
  video: 'Video'
}

function MediaIcon({ name }) {
  const paths = {
    mic: <>
      <rect x="9" y="2" width="6" height="13" rx="3"/>
      <path d="M5 10v2a7 7 0 0 0 14 0v-2M12 19v3m-4 0h8"/>
    </>,
    camera: <>
      <path d="M8 5l2-2h4l2 2h4a2 2 0 0 1 2 2v12H2V7a2 2 0 0 1 2-2Z"/>
      <circle cx="12" cy="12" r="4"/>
    </>,
    image: <>
      <rect x="3" y="3" width="18" height="18" rx="3"/>
      <circle cx="8" cy="8" r="1.5"/>
      <path d="m3 17 6-6 4 4 3-3 5 5"/>
    </>,
    video: <>
      <rect x="2" y="5" width="14" height="14" rx="3"/>
      <path d="m16 10 6-4v12l-6-4"/>
    </>,
  }

  return (
    <svg
      width="21"
      height="21"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {paths[name]}
    </svg>
  )
}

function stopStream(stream) {
  stream?.getTracks().forEach(track => track.stop())
}

function recordingFormat() {
  if (!window.MediaRecorder) return null

  const supported = [
    'audio/webm;codecs=opus',
    'audio/ogg;codecs=opus',
    'audio/mp4;codecs=mp4a.40.2',
    'audio/mp4',
  ]

  return supported.find(type =>
    MediaRecorder.isTypeSupported(type)
  )
}

function formatTime(seconds) {
  return Math.floor(seconds / 60) + ':' +
    String(seconds % 60).padStart(2, '0')
}

export default function ChatMediaControls({
  disabled = false,
  initialCaption = '',
  onSend,
}) {
  const [menu, setMenu] = useState(false)
  const [mode, setMode] = useState('')
  const [draft, setDraft] = useState(null)
  const [caption, setCaption] = useState('')
  const [error, setError] = useState('')
  const [ready, setReady] = useState(false)
  const [seconds, setSeconds] = useState(0)
  const [sending, setSending] = useState(false)

  const rootRef = useRef(null)
  const dialogRef = useRef(null)
  const batch = useRef(null)
  const galleryRef = useRef(null)
  
  const captureRef = useRef(null)
  const cameraRef = useRef(null)
  const streamRef = useRef(null)
  const recorderRef = useRef(null)
  const timerRef = useRef(null)
  const timeoutRef = useRef(null)
  const urlRef = useRef('')
  const generation = useRef(0)
  const sendLock = useRef(false)

  
  const voice =
    mode === 'voice' || draft?.kind === 'audio'

  const modalOpen = Boolean(mode && !voice)

  const [paused, setPaused] = useState(false)

  const elapsed = useRef(0)
  const clock = useRef(0)
  const instant = useRef(false)
  const wave = useRef(null)

  useEffect(() => {

    if (
      mode !== 'voice' ||
      !ready ||
      !window.AudioContext
    ) return

    const ctx = new AudioContext()

    const analyser = ctx.createAnalyser()

    ctx.createMediaStreamSource(
      streamRef.current
    ).connect(analyser)

    analyser.fftSize = 256

    const data = new Uint8Array(256)

    const bars = Array(50).fill(2)

    const timer = setInterval(() => {

      if (
        !wave.current ||
        recorderRef.current?.state !== 'recording'
      ) return

      analyser.getByteTimeDomainData(data)

      bars.shift()

      bars.push(
        Math.min(
          28,
          2 + Math.max(
            ...data.map(x => Math.abs(x - 128))
          ) * 0.7
        )
      )

      const g = wave.current.getContext('2d')

      g.clearRect(0, 0, 200, 32)

      g.fillStyle = '#ffd59d'

      bars.forEach((h, i) => {
        g.fillRect(i * 4, 16 - h / 2, 2, h)
      })

    }, 70)

    return () => {
      clearInterval(timer)
      ctx.close()
    }

  }, [mode, ready])

  function pause() {

    const r = recorderRef.current

    if (r?.state === 'recording') {

      elapsed.current +=
        performance.now() - clock.current

      r.pause()

      setPaused(true)

    } else if (r?.state === 'paused') {

      clock.current = performance.now()

      r.resume()

      setPaused(false)

    }
  }
  

  useEffect(() => {
    if (!menu) return

    function outside(event) {
      if (!rootRef.current?.contains(event.target)) {
        setMenu(false)
      }
    }

    function escape(event) {
      if (event.key === 'Escape') setMenu(false)
    }

    document.addEventListener('pointerdown', outside)
    document.addEventListener('keydown', escape)

    return () => {
      document.removeEventListener('pointerdown', outside)
      document.removeEventListener('keydown', escape)
    }
  }, [menu])

  useEffect(() => () => {
    generation.current += 1

    clearInterval(timerRef.current)
    clearTimeout(timeoutRef.current)

    if (recorderRef.current?.state !== 'inactive') {
      try {
        recorderRef.current?.stop()
      } catch {
        // Already stopped.
      }
    }

    stopStream(streamRef.current)

    if (urlRef.current) {
      URL.revokeObjectURL(urlRef.current)
    }
  }, [])

  function stopCapture() {
    clearInterval(timerRef.current)
    clearTimeout(timeoutRef.current)

    if (recorderRef.current?.state !== 'inactive') {
      try {
        recorderRef.current?.stop()
      } catch {
        // Already stopped.
      }
    }

    recorderRef.current = null
    stopStream(streamRef.current)
    streamRef.current = null
  }

  function close() {
    if (sendLock.current) return

    generation.current += 1

    stopCapture()

    if (urlRef.current) {
      URL.revokeObjectURL(urlRef.current)
    }

    urlRef.current = ''

    batch.current = null
    setDraft(null)
    setMode('')
    setMenu(false)
    setReady(false)
    setError('')
  }

  function prepare(file, kind) {
    if (!file) return

    setMenu(false)
    setMode('preview')
    setError('')
    setDraft(null)

    if (urlRef.current) {
      URL.revokeObjectURL(urlRef.current)
    }

    urlRef.current = ''

    if (
      !file.size ||
      file.size > LIMITS[kind] * 1024 * 1024
    ) {
      setError(
        'Choose a non-empty ' +
        TITLES[kind].toLowerCase() +
        ' file no larger than ' +
        LIMITS[kind] + ' MB.'
      )

      return
    }

    const url = URL.createObjectURL(file)

    urlRef.current = url

    setDraft({ file, kind, url })
    setCaption(initialCaption)
  }

  async function pick(event) {

    const input = event.target

    const files = Array.from(input.files || [])
    const file = files[0]
    batch.current = null

    input.value = ''

    if (!file) return
    if (files.length > 1) {
      if (files.some(f => !['image/jpeg','image/png','image/webp'].includes(f.type) || !f.size || f.size > LIMITS.image * 1048576)) {
        setMenu(false)
        setDraft(null)
        setError('For multiple uploads, choose JPEG, PNG or WebP photos up to 10 MB each.')
        setMode('preview')
        return
      }
      batch.current = { id:newAlbum(), files, next:0 }
    }

    const id = ++generation.current

    try {

      const head = new Uint8Array(
        await file.slice(0, 16).arrayBuffer()
      )

      if (id !== generation.current) return

      const type = String.fromCharCode(
        ...head.slice(4, 8)
      )

      const brand = String.fromCharCode(
        ...head.slice(8, 12)
      )

      const mp4 =
        file.type === 'video/mp4' ||
        file.name.toLowerCase().endsWith('.mp4')

      const video =
        mp4 ||
        (
          type === 'ftyp' &&
          !file.type.startsWith('image/') &&
          !['heic','heix','avif','mif1'].includes(brand)
        )

      if (
        video &&
        (
          type !== 'ftyp' ||
          brand === 'qt  '
        )
      ) {

        throw Error(
          'Choose a valid H.264 MP4 file.'
        )

      }

      if (
        video &&
        file.type !== 'video/mp4'
      ) {

        prepare(

          new File(
            [file],
            file.name,
            {
              type: 'video/mp4'
            }
          ),

          'video'

        )

      } else {

        prepare(
          file,
          video ? 'video' : 'image'
        )

      }

    } catch (e) {

      setDraft(null)

      setMode('preview')

      setError(
        e.message || 'Cannot read file.'
      )

    }

  }

  async function openCamera() {
    setMenu(false)

    if (
      !navigator.mediaDevices?.getUserMedia ||
      window.matchMedia('(pointer: coarse)').matches
    ) {
      captureRef.current?.click()
      return
    }

    const version = ++generation.current

    setMode('camera')
    setError('')
    setReady(false)

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: {
            ideal: 'environment'
          }
        },
        audio: false,
      })

      if (
        version !== generation.current ||
        !cameraRef.current
      ) {
        stopStream(stream)
        return
      }

      streamRef.current = stream
      cameraRef.current.srcObject = stream

    } catch {
      if (version === generation.current) {
        setError(
          'Camera unavailable. Check camera permission or choose a photo.'
        )
      }
    }
  }

  function capturePhoto() {
    const video = cameraRef.current

    if (!video?.videoWidth || !video.videoHeight || video.readyState < 2) {
      setReady(false)
      return
    }

    const version = generation.current

    const canvas = document.createElement('canvas')

    const scale = Math.min(
      1,
      4096 / Math.max(
        video.videoWidth,
        video.videoHeight
      )
    )

    canvas.width = Math.round(video.videoWidth * scale)
    canvas.height = Math.round(video.videoHeight * scale)

    const context = canvas.getContext('2d')

    if (!context) return

    context.drawImage(
      video,
      0,
      0,
      canvas.width,
      canvas.height
    )

    canvas.toBlob(blob => {
      if (version !== generation.current) return

      if (!blob) {
        setError('Unable to capture photo.')
        return
      }

      stopCapture()

      prepare(
        new File([blob], 'camera.jpg', {
          type: 'image/jpeg'
        }),
        'image'
      )

    }, 'image/jpeg', 0.9)
  }

  async function startVoice() {
    setMenu(false)
    setMode('voice')
    instant.current = false
    setPaused(false)
    elapsed.current = 0
    setSeconds(0)
    setReady(false)
    setError('')

    const version = ++generation.current

    try {
      const mimeType = recordingFormat()

      if (
        !mimeType ||
        !navigator.mediaDevices?.getUserMedia
      ) {
        throw new Error(
          'Voice recording is not supported in this browser.'
        )
      }

      const stream =
        await navigator.mediaDevices.getUserMedia({
          audio: true
        })

      if (version !== generation.current) {
        stopStream(stream)
        return
      }

      streamRef.current = stream

      const recorder = new MediaRecorder(stream, {
        mimeType,
        audioBitsPerSecond: 96000
      })

      recorderRef.current = recorder

      const chunks = []

      let bytes = 0

      recorder.ondataavailable = event => {

        if (version !== generation.current) return

        if (event.data.size) {
          bytes += event.data.size

          if (bytes > LIMITS.audio * 1024 * 1024) {
            generation.current += 1
            stopCapture()
            setReady(false)
            setError('Voice recording exceeds 10 MB.')
            return
          }

          chunks.push(event.data)
        }
      }

      recorder.onerror = () => {

        if (version !== generation.current) return

        generation.current += 1

        stopCapture()
        setReady(false)
        setError('Voice recording failed. Please try again.')
      }

      recorder.onstop = () => {

        if (version !== generation.current) return

        stopCapture()
        setReady(false)

        const type = (
          recorder.mimeType || mimeType
        ).split(';')[0]

        const extension =
          type === 'audio/mp4'
            ? 'm4a'
            : type === 'audio/ogg'
              ? 'ogg'
              : 'webm'

        const file = new File(
          chunks,
          'voice.' + extension,
          { type }
        )

        prepare(file, 'audio')

        if (instant.current && file.size) {
          send(
            { file, kind: 'audio' },
            initialCaption
          )
        }
      }

      recorder.start(250)

      clock.current = performance.now()

      setReady(true)

      timerRef.current = setInterval(() => {

        if (recorder.state !== 'recording') return

        const ms =
          elapsed.current +
          performance.now() -
          clock.current

        setSeconds(Math.floor(ms / 1000))

        if (ms >= 299000) {
          recorder.stop()
        }

      }, 150)

    } catch (err) {
      if (version !== generation.current) return

      stopCapture()
      setReady(false)

      setError(
        err.message || 'Microphone unavailable.'
      )
    }
  }

  function finishVoice() {
    if (['recording','paused'].includes(recorderRef.current?.state)) {
      setReady(false)
      recorderRef.current.stop()
    }
  }

  async function send(
      draftOverride = draft,
      captionOverride = caption
    ) {

    const draft = draftOverride
    const caption = captionOverride
    if (sendLock.current || !draft) return

    sendLock.current = true

    setSending(true)
    setError('')

    try {
      const queue = batch.current
      if (queue) {
        queue.files[0] = draft.file
        while (queue.next < queue.files.length) {
          const index = queue.next
          const ok = await onSend(queue.files[index], 'image', index ? '' : caption.trim(), queue.id, index > 0)
          if (!ok) throw new Error('Photo upload failed. Retry to continue.')
          queue.next++
        }
        sendLock.current = false
        close()
        return
      }
      const success = await onSend(
        draft.file,
        draft.kind,
        caption.trim()
      )

      if (!success) {
        throw new Error(
          'Unable to send attachment. Please try again.'
        )
      }

      sendLock.current = false

      close()

    } catch (err) {
      setError(
        err.message || 'Unable to send attachment.'
      )

    } finally {
      sendLock.current = false
      setSending(false)
    }
  }

  return (

    <div
      ref={rootRef}
      className={voice ? 'gemVoice gem' : 'gemTools'}
    >

      <input
        hidden
        ref={galleryRef}
        multiple
        type="file"
        accept="image/jpeg,image/png,image/webp,video/mp4,.mp4"
        onChange={pick}
      />

      <input
        hidden
        ref={captureRef}
        type="file"
        accept="image/*"
        capture="environment"
        onChange={e => pick(e, 'image')}
      />

      {!voice && (

        <>

          <button
            type="button"
            aria-label="Attach"
            aria-expanded={menu}
            disabled={disabled}
            onClick={() => setMenu(!menu)}
          >
            <Icon name="plus" size={22}/>
          </button>

          {menu && (

            <div className="gemMenu gem">

              <button
                type="button"

                onClick={() => {
                  setMenu(false)
                  galleryRef.current.click()
                }}
              >
                <MediaIcon name="image"/>
                Photos and videos
              </button>

              <button
                type="button"
                onClick={openCamera}
              >
                <MediaIcon name="camera"/>
                Camera
              </button>

            </div>

          )}

          {!initialCaption.trim() && (

            <button
              type="button"
              className="gemMic"
              disabled={disabled}
              aria-label="Record voice"
              onClick={startVoice}
            >
              <MediaIcon name="mic"/>
            </button>

          )}

        </>

      )}

      {voice && (

        <>

          <button
            type="button"
            aria-label="Discard recording"
            disabled={sending}
            onClick={close}
          >
            <svg
              width="20"
              height="20"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.7"
            >
              <path d="M3 6h18M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7m4-7v7"/>
            </svg>
          </button>

          {draft ? (

            <audio
              controls
              src={draft.url}
            />

          ) : (

            <>

              <span>
                {ready ? formatTime(seconds) : '…'}
              </span>

              <canvas
                width="200"
                height="32"
                ref={wave}
              />

              {ready && (

                <>

                  <button
                    type="button"
                    onClick={pause}
                    aria-label={paused ? 'Resume' : 'Pause'}
                  >
                    {paused ? '▶' : 'Ⅱ'}
                  </button>

                  <button
                    type="button"
                    aria-label="Stop and preview"
                    title="Stop and preview"
                    onClick={finishVoice}
                  >
                    ■
                  </button>

                </>

              )}

            </>

          )}

          <button
            type="button"
            className="gemGo"
            aria-label="Send voice"
            disabled={sending || (!ready && !draft)}

            onClick={() => {

              if (draft) {

                send()

              } else {

                instant.current = true

                finishVoice()

              }

            }}
          >
            <Icon name="send"/>
          </button>

        </>

      )}

      

{modalOpen && (

  <ChatDialog
    dialogRef={dialogRef}
    className="lensCard"
    aria-label="Media preview"

    onCancel={e => {
      e.preventDefault()
      close()
    }}
  >

    <div className="lensHead">

      <button
        type="button"
        aria-label="Close"
        disabled={sending}
        onClick={close}
      >
        <Icon name="close" size={22}/>
      </button>

      <strong>
        {mode === 'camera'
          ? 'Take photo'
          : batch.current ? batch.current.files.length + ' photos' : TITLES[draft?.kind] || 'Preview'}
      </strong>

      <small>
        {draft &&
          (draft.file.size / 1048576).toFixed(2)
          + ' MB'}
      </small>

    </div>

    {draft && batch.current && <div className="batchStrip" aria-label="Photos to send">
      {batch.current.files.map((file,i) => <PhotoThumb key={i} file={i ? file : draft.file} />)}
    </div>}
    {mode === 'camera' ? (

      <>

        <div className="lensStage">

          <video
            ref={cameraRef}
            autoPlay
            muted
            playsInline
            onCanPlay={() => setReady(true)}
            onPlaying={() => setReady(true)}
          />

          {!ready && !error && (
            <span>Starting camera…</span>
          )}

        </div>

        <button
          type="button"
          className="lensAction"
          disabled={!ready}
          onClick={capturePhoto}
        >
          <MediaIcon name="camera"/>
          Capture photo
        </button>

      </>

    ) : draft && (

      <LensPreview
        key={draft.url}
        draft={draft}
        caption={caption}
        setCaption={setCaption}
        sending={sending}
        replacePhoto={file => {
          if (file.size > LIMITS.image * 1048576) throw new Error('Crop exceeds the image size limit.')
          const url = URL.createObjectURL(file)
          URL.revokeObjectURL(urlRef.current)
          urlRef.current = url
          setDraft({file, url, kind:'image'})
        }}
        submit={file => send({ ...draft, file }, caption)}
      />

    )}

    {error && (
      <p role="alert">{error}</p>
    )}

  </ChatDialog>

)}

{voice && error && (
        <small role="alert">{error}</small>
      )}

    </div>

  )
}



// RELIABLE PHOTO AND VIDEO PREVIEW


function PhotoThumb({file}) {
  const ref = useRef(null)
  useEffect(() => {
    const url = URL.createObjectURL(file)
    ref.current.src = url
    return () => URL.revokeObjectURL(url)
  },[file])
  return <img alt="" ref={ref}/>
}
