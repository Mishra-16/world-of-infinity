import LensField from './LensField'
import emojiData from '../assets/emoji-catalog.json'
import {
  useState,
  useEffect,
  useRef
} from 'react'

import Icon from './Icon'
import './MediaEditor.css'


const mediaPaths = {
  Crop:'M6 2v16h16M2 6h16v16',
  Undo:'M9 5 4 10l5 5M4 10h10a6 6 0 0 1 6 6v3',
  Redo:'m15 5 5 5-5 5m5-5H10a6 6 0 0 0-6 6v3',
  Enhance:'m10 3 2.2 6.8L19 12l-6.8 2.2L10 21l-2.2-6.8L1 12l6.8-2.2ZM19 2v5m-2.5-2.5h5',
  Pen:'m4 16 12-12a2.8 2.8 0 0 1 4 4L8 20l-5 1ZM14 6l4 4',
  Text:'M4 7V4h16v3M12 4v16m-4 0h8',
  Rectangle:'M5 4h14q2 0 2 2v12q0 2-2 2H5q-2 0-2-2V6q0-2 2-2Z',
  Pixelate:'M4 4h6v6H4ZM14 4h6v6h-6ZM4 14h6v6H4Zm10 0h2v2h-2Zm5 5h1v1h-1Z',
  Emoji:'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0ZM8 14a5 5 0 0 0 8 0M9 9h.1M15 9h.1',
  Sticker:'M3 7a4 4 0 0 1 4-4h10a4 4 0 0 1 4 4v6l-8 8H7a4 4 0 0 1-4-4ZM13 21v-4a4 4 0 0 1 4-4h4',
  'Copy frame':'M9 9h12v12H9ZM5 15H3V3h12v2',
  Download:'M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4'
}
function MediaGlyph({ name, fallback }) {
  if (!mediaPaths[name]) return fallback
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7"
    strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={mediaPaths[name]}/></svg>
}

const tools = [
  ['Undo', '↶'],
  ['Redo', '↷'],
  ['Enhance', '✧'],
  ['Pen', '✎'],
  ['Text', 'Aa'],
  ['Rectangle', '□'],
  ['Pixelate', '⠿'],
  ['Emoji', '☺'],
  ['Sticker', '❖'],
  ['Copy frame', '⧉'],
  ['Download', '↓'],
]

const mp4 =
  'video/mp4;codecs="avc1.42E01F,mp4a.40.2"'


// DRAW MEDIA AND EDITS

function paint(canvas, source, ops) {

  const g = canvas.getContext('2d')

  const w = canvas.width
  const h = canvas.height

  g.clearRect(0, 0, w, h)

  if (
    ops.filter(o =>
      o.tool === 'Enhance'
    ).length % 2
  ) {
    g.filter =
      'contrast(1.12) saturate(1.26) brightness(1.06)'
  }

  g.drawImage(source, 0, 0, w, h)

  g.filter = 'none'

  for (const op of ops) {

    const {
      tool,
      points,
      color,
      value
    } = op

    const [x, y] = points[0]
    const [u, v] = points.at(-1)

    const a = Math.min(x, u)
    const b = Math.min(y, v)

    const dx = Math.abs(x - u)
    const dy = Math.abs(y - v)

    const unit = Math.min(w, h)

    g.lineWidth = Math.max(2, unit / 135)

    g.lineCap = 'round'
    g.lineJoin = 'round'

    g.strokeStyle = color || '#ffffff'
    g.fillStyle = color || '#ffffff'


    // FREEHAND DRAWING

    if (tool === 'Pen') {

      g.beginPath()

      points.forEach(([i, j]) => {
        g.lineTo(i, j)
      })

      g.lineTo(u + .1, v + .1)

      g.stroke()

    }


    // RECTANGLE

    else if (tool === 'Rectangle') {

      g.strokeRect(a, b, dx, dy)

    }


    // PIXELATION

    else if (
      tool === 'Pixelate' &&
      dx >= 2 &&
      dy >= 2
    ) {

      const tiny =
        document.createElement('canvas')

      tiny.width = Math.max(
        1,
        Math.floor(dx * 34 / unit)
      )

      tiny.height = Math.max(
        1,
        Math.floor(dy * 34 / unit)
      )

      tiny.getContext('2d').drawImage(
        canvas,
        a, b,
        dx, dy,
        0, 0,
        tiny.width,
        tiny.height
      )

      g.imageSmoothingEnabled = false

      g.drawImage(
        tiny,
        a, b,
        dx, dy
      )

      g.imageSmoothingEnabled = true

    }


    // TEXT, EMOJI AND STICKERS

    else if (
      ['Text', 'Emoji', 'Sticker'].includes(tool)
    ) {

      g.save()

      g.textAlign = 'center'
      g.textBaseline = 'middle'

      g.font =
        'bold ' +
        unit * (tool === 'Text' ? .075 : .14) +
        'px sans-serif'

      g.shadowBlur = 4
      g.shadowColor = 'black'

      g.fillText(
        value,
        x,
        y,
        w * .95
      )

      g.restore()

    }
  }
}


// PHOTO EXPORT

function picture(canvas, type = 'image/png') {

  return new Promise((resolve, reject) => {

    canvas.toBlob(

      blob => {

        if (blob) {
          resolve(blob)
        } else {
          reject(
            new Error('Image export failed.')
          )
        }

      },

      type,
      .94

    )

  })

}


// VIDEO EXPORT

async function movie(
  src,
  canvas,
  ops,
  signal,
  progress
) {

  if (
    !window.MediaRecorder?.isTypeSupported(mp4) ||
    !canvas.captureStream
  ) {
    throw new Error(
      'MP4 editing requires H.264 and AAC recording support. Try current Chrome.'
    )
  }

  const video =
    document.createElement('video')

  video.playsInline = true
  video.src = src

  const ctx = new AudioContext()

  const audio =
    ctx.createMediaStreamDestination()

  const stream = canvas.captureStream(30)

  stream.addTrack(
    audio.stream.getAudioTracks()[0]
  )

  let frame
  let rec
  let timer

  try {

    ctx.createMediaElementSource(
      video
    ).connect(audio)

    await ctx.resume()

    signal.throwIfAborted()

    const chunks = []

    rec = new MediaRecorder(
      stream,
      {
        mimeType: mp4,
        videoBitsPerSecond: 4000000
      }
    )

    await new Promise((resolve, reject) => {

      let size = 0

      const fail = () => reject(
        new Error(
          'Video export failed. Keep this tab open and try again.'
        )
      )

      signal.addEventListener(
        'abort',
        fail,
        { once: true }
      )

      video.onerror = fail
      rec.onerror = fail

      rec.ondataavailable = event => {

        size += event.data.size

        if (size > 25 * 1024 * 1024) {

          reject(
            new Error(
              'Edited video exceeds 25 MB.'
            )
          )

        } else if (event.data.size) {

          chunks.push(event.data)

        }
      }

      rec.onstop = resolve

      video.onended = () => {

        if (rec.state === 'recording') {
          rec.stop()
        }

      }

      function draw() {

        try {

          paint(canvas, video, ops)

          progress(
            Math.floor(
              100 * video.currentTime /
              video.duration
            ) || 0
          )

          frame =
            requestAnimationFrame(draw)

        } catch {

          fail()

        }
      }

      video.onplaying = () => {

        if (rec.state !== 'inactive') return

        clearTimeout(timer)

        timer = setTimeout(
          fail,
          (video.duration + 30) * 1000
        )

        rec.start(1000)

        draw()

      }

      timer = setTimeout(fail, 20000)

      video.play().catch(fail)

    })

    if (!chunks.length) {
      throw new Error('Empty video export.')
    }

    return new Blob(
      chunks,
      { type: 'video/mp4' }
    )

  } finally {

    cancelAnimationFrame(frame)

    clearTimeout(timer)

    video.pause()

    if (rec?.state === 'recording') {
      rec.stop()
    }

    stream.getTracks().forEach(
      track => track.stop()
    )

    ctx.close()

  }
}


// MAIN MEDIA EDITOR

export default function MediaEditor({
  draft,
  caption,
  setCaption,
  sending,
  submit, replacePhoto
}) {

  const photo = draft.kind === 'image'

  const source = useRef(null)
  const canvas = useRef(null)
  const [crop, setCrop] = useState(null)
  const anchor = useRef(null)
  const stroke = useRef(null)
  const job = useRef(null)

  const [ops, setOps] = useState([])
  const [redo, setRedo] = useState([])

  const [tool, setTool] = useState('')

  const [color, setColor] =
    useState('#ffcf52')

  const [label, setLabel] = useState('')

  const [stamp, setStamp] = useState('🔥')

  const [ready, setReady] = useState(false)
  const [busy, setBusy] = useState(false)

  const [note, setNote] = useState('')

  const [playing, setPlaying] =
    useState(false)

  const [time, setTime] = useState(0)

  const locked = busy || sending

  useEffect(() => {

    return () => job.current?.abort()

  }, [])

  useEffect(() => {

    if (!ready) return

    let id

    function draw() {

      paint(
        canvas.current,
        source.current,
        ops
      )

      if (playing) {
        id = requestAnimationFrame(draw)
      }

    }

    draw()

    return () => cancelAnimationFrame(id)

  }, [ready, ops, playing])


  useEffect(() => {
    const dialog = canvas.current.closest('dialog')
    const viewport = window.visualViewport
    if (!dialog || !viewport) return
    function fit() {
      dialog.style.setProperty('--visibleHeight', viewport.height + 'px')
      dialog.style.setProperty('--visibleTop', viewport.offsetTop + 'px')
    }
    fit()
    viewport.addEventListener('resize', fit)
    viewport.addEventListener('scroll', fit)
    return () => {
      viewport.removeEventListener('resize', fit)
      viewport.removeEventListener('scroll', fit)
    }
  }, [])

  // Render the guide only on the preview. Export from the clean source.
  useEffect(() => {
    if (!ready || !photo) return
    const c = canvas.current
    paint(c,source.current,ops)
    if (!crop) return
    const [x,y,r,b] = cropPixels(c)
    const g = c.getContext('2d')
    g.save()
    g.beginPath()
    g.rect(0,0,c.width,c.height)
    g.rect(x,y,r-x,b-y)
    g.fillStyle = '#100702a6'
    g.fill('evenodd')
    g.lineWidth = Math.max(2,c.width/220)
    g.strokeStyle = 'white'
    g.strokeRect(x,y,r-x,b-y)
    g.restore()
    function cropPixels(el) {
      return crop.map((v,i) => Math.round(v*(i%2 ? el.height : el.width)/100))
    }
  }, [crop,ready,photo,ops])

  function cropPoint(event) {
    return point(event).map((v,i) => Math.round(100*v/(i ? canvas.current.height : canvas.current.width)))
  }

  async function finishCrop() {
    const c = canvas.current
    const [x,y,r,b] = crop.map((v,i) => Math.round(v*(i%2 ? c.height : c.width)/100))
    if (r-x < 2 || b-y < 2) return setNote('Select a larger area.')
    setBusy(true)
    try {
      const out = document.createElement('canvas')
      out.width = r-x
      out.height = b-y
      paint(c,source.current,ops)
      out.getContext('2d').drawImage(c,-x,-y)
      const blob = await picture(out, 'image/jpeg')
      if (canvas.current === c) replacePhoto(new File([blob],'crop.jpg',{type:blob.type}))
    } catch (error) {
      setBusy(false)
      setCrop([...crop])
      setNote(error.message)
    }
  }

  // INITIALIZE PREVIEW

  function init() {

    const el = source.current
    const c = canvas.current

    const w =
      el.videoWidth || el.naturalWidth

    const h =
      el.videoHeight || el.naturalHeight

    const scale = Math.min(
      1,
      (photo ? 4096 : 1280) /
      Math.max(w, h)
    )

    c.width = Math.max(
      2,
      Math.round(w * scale / 2) * 2
    )

    c.height = Math.max(
      2,
      Math.round(h * scale / 2) * 2
    )

    setReady(true)

  }


  function commit(op) {

    setOps([...ops, op])

    setRedo([])

  }


  function point(e) {

    const c = canvas.current

    const r = c.getBoundingClientRect()

    return [

      [e.clientX - r.left, r.width, c.width],

      [e.clientY - r.top, r.height, c.height]

    ].map(([x, len, n]) =>

      Math.max(
        0,
        Math.min(n, x * n / len)
      )

    )

  }


  function start(e) {

    if (
      !tool ||
      locked ||
      !ready ||
      !e.isPrimary
    ) return

    if (
      tool === 'Text' &&
      !label.trim()
    ) {

      setNote('Enter text first.')

      return

    }

    if (!photo) {
      source.current.pause()
    }

    e.currentTarget.setPointerCapture(
      e.pointerId
    )

    const op = {

      tool,
      color,

      points: [point(e)],

      value:
        tool === 'Text' ? label : stamp

    }

    if (
      ['Text', 'Emoji', 'Sticker'].includes(tool)
    ) {

      commit(op)

    } else {

      stroke.current = op

    }

  }


  function move(e) {

    if (
      !stroke.current ||
      !e.isPrimary
    ) return

    stroke.current.points.push(point(e))

    paint(
      canvas.current,
      source.current,
      [...ops, stroke.current]
    )

  }


  // TOOLBAR ACTIONS

  async function action(name) {

    setNote('')

    if (name === 'Crop') {
      document.activeElement?.blur()
      setTool('')
      setCrop([5,5,95,95])
      return
    }
    if (name === 'Undo') {

      setRedo([...redo, ops.at(-1)])

      setOps(ops.slice(0, -1))

      return

    }

    if (name === 'Redo') {

      setOps([...ops, redo.at(-1)])

      setRedo(redo.slice(0, -1))

      return

    }

    if (name === 'Enhance') {

      commit({
        tool: name,
        points: [[0, 0]]
      })

      return

    }

    if (
      ![
        'Copy frame',
        'Download',
        'Send'
      ].includes(name)
    ) {

      setTool(tool === name ? '' : name)

      if (name === 'Emoji') {
        setStamp('🔥')
      }

      if (name === 'Sticker') {
        setStamp('💎')
      }

      return

    }

    if (!photo) {
      source.current.pause()
    }

    setBusy(true)

    const control = new AbortController()

    job.current = control

    try {

      const c = canvas.current

      paint(c, source.current, ops)


      // COPY IMAGE OR VIDEO FRAME

      if (name === 'Copy frame') {

        await navigator.clipboard.write([

          new ClipboardItem({

            'image/png': picture(c)

          })

        ])

        setNote('Copied image')

        return

      }


      let file = draft.file

      if (ops.length) {

        const out = c.cloneNode()

        let blob

        if (photo) {

          paint(out, source.current, ops)

          blob = await picture(
            out,
            'image/jpeg'
          )

        } else {

          setNote('Preparing video…')

          blob = await movie(

            draft.url,
            out,
            ops,
            control.signal,

            n => setNote(
              'Exporting ' + n + '%'
            )

          )

        }

        if (
          blob.size >
          (photo ? 10 : 25) * 1048576
        ) {

          throw new Error(
            'Edited file exceeds the upload limit.'
          )

        }

        file = new File(

          [blob],

          photo
            ? 'edited.jpg'
            : 'edited.mp4',

          { type: blob.type }

        )

      }

      control.signal.throwIfAborted()

      setNote('')


      // SEND OR DOWNLOAD

      if (name === 'Send') {

        document.activeElement?.blur()
        await submit(file)

      } else {

        const a =
          document.createElement('a')

        a.href = URL.createObjectURL(file)

        a.download = file.name

        a.click()

        setTimeout(() => {

          URL.revokeObjectURL(a.href)

        }, 30000)

      }

    } catch (e) {

      setNote(e.message)

    } finally {

      setBusy(false)

    }

  }


  return (

    <div className="ed" data-cropping={!!crop}>

      <div className="edTools">

        {(photo ? [...tools, ["Crop","Crop"]] : tools).map(([name, icon]) => (

          <button

            type="button"

            key={name}

            title={name}

            aria-label={name}

            aria-pressed={tool === name}

            disabled={

              !ready ||
              locked ||

              (name === 'Undo' && !ops.length) ||

              (name === 'Redo' && !redo.length)

            }

            onClick={() => action(name)}>
            <MediaGlyph name={name} fallback={icon}/>

          </button>

        ))}

      </div>


      {tool && (

        <div className="edOpts">

          {[
            'Text',
            'Pen',
            'Rectangle'
          ].includes(tool) && (

            <input

              type="color"

              aria-label="Ink"

              value={color}

              onChange={e =>
                setColor(e.target.value)
              }

            />

          )}

          {tool === 'Text' && (

            <input

              placeholder="Enter text"

              maxLength={80}

              value={label}

              onChange={e =>
                setLabel(e.target.value)
              }

            />

          )}

          {['Emoji', 'Sticker'].includes(tool)

            ? (

              tool === 'Emoji'

                ? ['🔥','😂','😍','👍','🥳','❤️']

                : ['💎','🌟','🚀','🏆','🌈','🎯']

            ).map(x => (

              <button

                type="button"

                key={x}

                aria-pressed={stamp === x}

                onClick={() => setStamp(x)}

              >

                {x}

              </button>

            ))

            : (

              <small>

                {tool === 'Text'

                  ? 'Tap to place'

                  : 'Drag to ' + tool.toLowerCase()}

              </small>

            )

          }

        </div>

      )}


      {photo ? (

        <img

          hidden

          ref={source}

          src={draft.url}

          alt="Selected media"

          onLoad={init}

          onError={() =>
            setNote('Cannot decode this photo.')
          }

        />

      ) : (

        <video

          hidden

          playsInline

          ref={source}

          src={draft.url}

          preload="auto"

          onLoadedData={init}

  onCanPlay={() => {

    if (!ready) init()

  }}

  onLoadedMetadata={e => {

    const v = e.currentTarget

    if (
      v.readyState < 2 &&
      v.duration > 0.1
    ) {

      v.currentTime = 0.05

    }

  }}

          onError={() =>
            setNote('Cannot play this video. Choose MP4 with H.264 video and AAC audio.')
          }

          onSeeked={() =>

            paint(
              canvas.current,
              source.current,
              ops
            )

          }

          onPlay={() => setPlaying(true)}

          onPause={() => setPlaying(false)}

          onTimeUpdate={e =>
            setTime(e.target.currentTime)
          }

        />

      )}


      

  {tool === 'Emoji' && (

    <MoreEmoji
      choose={setStamp}
      stamp={stamp}
    />

  )}

  <div className="edStage">

    {!ready && !note && (
      <span>Loading preview…</span>
    )}

        <canvas

          ref={canvas}

          onPointerDown={e => {
            if (!crop) return start(e)
            if (!e.isPrimary || locked) return
            e.currentTarget.setPointerCapture(e.pointerId)
            anchor.current = cropPoint(e)
          }}
          onPointerMove={e => {
            if (!crop) return move(e)
            if (!anchor.current || !e.isPrimary) return
            const [x,y] = anchor.current
            const [r,b] = cropPoint(e)
            if (x !== r && y !== b) setCrop([Math.min(x,r),Math.min(y,b),Math.max(x,r),Math.max(y,b)])
          }}

          onPointerCancel={() => {
            if (crop) { anchor.current=null; return }

            stroke.current = null

            paint(
              canvas.current,
              source.current,
              ops
            )

          }}

          onPointerUp={e => {
            if (crop) { anchor.current=null; return }

            if (
              stroke.current &&
              e.isPrimary
            ) {

              move(e)

              commit(stroke.current)

              stroke.current = null

            }

          }}

        />

      </div>


      {!photo && ready && (

        <div className="edOpts">

          <button

            type="button"

            disabled={locked}

            aria-label={playing ? 'Pause' : 'Play'}

            onClick={() =>

              playing

                ? source.current.pause()

                : source.current.play()

            }

          >

            {playing ? 'Ⅱ' : '▶'}

          </button>

          <input

            type="range"

            aria-label="Seek"

            min="0"

            step=".01"

            max={source.current?.duration || 1}

            value={time}

            onChange={e => {

              source.current.currentTime =
                Number(e.target.value)

              setTime(Number(e.target.value))

            }}

          />

          <small>

            {Math.floor(time)}s

          </small>

        </div>

      )}


      {note && (

        <p role="status">

          {note}

        </p>

      )}


      {crop && <div className="cropPanel">
        {['Left','Top','Right','Bottom'].map((name,i) =>
          <label key={name}>{name}
            <input type="range" min={i<2 ? 0 : crop[i-2]+1} max={i<2 ? crop[i+2]-1 : 100}
              value={crop[i]} disabled={locked}
              onChange={e => setCrop(crop.map((v,j)=> i===j ? Number(e.target.value) : v))}/>
          </label>)}
        <button data-dismiss="" type="button" disabled={locked} onClick={()=>setCrop(null)}>Cancel</button>
        <button type="button" disabled={locked} onClick={finishCrop}>Done</button>
      </div>}
      <div className="lensFoot">

        <textarea

          rows={1}

          placeholder="Add a caption"

          maxLength={2000}

          value={caption}

          disabled={locked}

          onChange={e =>
            setCaption(e.target.value)
          }

        />

        <button

          type="button"

          className="lensAction"

          aria-label="Send"

          disabled={locked || !ready}

          onClick={() => action('Send')}

        >

          <Icon name="send"/>

        </button>

      </div>

    </div>

  )

}

function MoreEmoji({
  choose,
  stamp
}) {

  const [open, setOpen] = useState(false)

  const [q, setQ] = useState('')

  const [limit, setLimit] = useState(60)

  const term = q.trim().toLowerCase()

  const list = open

    ? Object.values(emojiData.groups)

        .flat()

        .filter(([icon, name]) =>

          icon.includes(term) ||

          name.toLowerCase().includes(term)

        )

    : []

  return (

    <div className="moreEmoji">

      <button
        type="button"
        data-dismiss={open ? '' : undefined} aria-expanded={open}
        onClick={() => setOpen(!open)}
      >

        {open ? 'Close' : '+ More'}

      </button>

      <span>

        {stamp} · Tap the preview to place

      </span>

      {open && (

        <>

          <LensField className="" onClear={() => { setQ(''); setLimit(60) }}>
            <input

              type="search"

              aria-label="Search emojis"

              placeholder="Search emojis…"

              value={q}

              onKeyDown={e => {

                if (e.key === 'Enter') {

                  e.preventDefault()

                }

              }}

              onChange={e => {

                setQ(e.target.value)

                setLimit(60)

              }}

            />
          </LensField>

          <div>

            {list.slice(0, limit).map(

              ([icon, name]) => (

                <button

                  type="button"

                  key={icon}

                  title={name}

                  aria-label={name}

                  onClick={() => {

                    choose(icon)

                    setOpen(false)

                  }}

                >

                  {icon}

                </button>

              )

            )}

            {!list.length && (

              <span>

                No matching emojis

              </span>

            )}

            {list.length > limit && (

              <button

                type="button"

                onClick={() =>
                  setLimit(limit + 60)
                }

              >

                More

              </button>

            )}

          </div>

        </>

      )}

    </div>

  )

}

