import { useChatMedia } from './useChatMedia'
import { attachPhotoGestures } from './photoGestures'
import { ChatDialog } from './ChatInteraction'
import { createPortal, flushSync } from 'react-dom'
import { useLayoutEffect, useEffect, useRef, useState } from "react"
import "./MediaViewer.css"

// Each slide delegates to its own message, even after switching photos.
const handlers = new WeakMap()

export default function MediaViewer({
  item,
  messages,
  kind,
  children, userId, actions,
  disabled = false,
}) {
  const [id, setId] = useState(null)
  const trigger = useRef(null)

  useLayoutEffect(() => {
    if (disabled || !actions) return
    handlers.set(item, actions)
    return () => { handlers.delete(item) }
  }, [item, actions, disabled])

  if (
    disabled ||
    !["image", "video"].includes(item.attachment?.kind)
  ) {
    return children
  }

  function open() {
    trigger.current?.querySelector("video")?.pause()
    setId(item.id)
  }

  const list = id === null
    ? []
    : messages.filter(
        m =>
          !m.hidden &&
          !m.deletedAt &&
          ["image", "video"].includes(m.attachment?.kind)
      )

  const index = list.findIndex(m => m.id === id)

  return (
    <>
      <div
        ref={trigger}
        className="mvThumb"
        onClickCapture={e => {
          if (e.target.tagName !== "IMG") return
          e.stopPropagation()
          open()
        }}
        onKeyDown={e => {
          if (e.target.tagName !== "IMG" || !["Enter", " "].includes(e.key)) return
          e.preventDefault()
          e.stopPropagation()
          open()
        }}
      >
        {children}

        {item.attachment.kind === "video" && (
          <button
            type="button"
            aria-label="Open media viewer"
            onClick={open}
          >
            <svg
              width="19"
              height="19"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.7"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M15 3h6v6M9 21H3v-6" />
              <path d="M21 3l-7 7M3 21l7-7" />
            </svg>
          </button>
        )}
      </div>

      {index >= 0 && (
        <Gallery userId={userId}
          list={list}
          index={index}
          kind={kind}
          change={setId}
        />
      )}
    </>
  )
}

const paths = {
  Reply: 'M10 5 3 12l7 7v-5q8 0 11 5 0-10-11-10Z',
  Star: 'm12 2 3 6.5 7 1-5 5 1 7-6-3.5-6 3.5 1-7-5-5 7-1Z',
  Pin: 'M7 3h10l-1 8 4 4H4l4-4ZM12 15v7',
  React: 'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M8 10h.4M16 10h.4M8 14q4 5 8 0',
  Forward: 'm14 5 7 7-7 7v-5q-8 0-11 5 0-10 11-10Z',
  More: 'M12 5h.4M12 12h.4M12 19h.4',
  Close: 'M5 5l14 14M19 5 5 19',
  Previous: 'm15 5-7 7 7 7',
  Next: 'm9 5 7 7-7 7',
}

function Tool({ name, label = name, ...props }) {
  return <button type="button" title={label} aria-label={label} data-tool={name} {...props}>
    <svg width="22" height="22" viewBox="0 0 24 24" stroke="currentColor"
      strokeWidth={name === 'More' ? 3.5 : 1.9} strokeLinecap="round" strokeLinejoin="round"
      fill={props['aria-pressed'] ? 'currentColor' : 'none'}>
      <path d={paths[name]} />
    </svg>
  </button>
}

function Thumbnail({ item, kind, active, choose, number }) {
  const ref = useRef(null)
  const { url } = useChatMedia(kind, item, { viewportRef: ref })
  useEffect(() => {
    if (active) ref.current?.scrollIntoView({block:'nearest', inline:'center'})
  }, [active])
  return <button type="button" ref={ref} onClick={choose} aria-current={active}
    aria-label={'View media ' + number}>
    {url ? <img src={url} alt="" /> : number}
  </button>
}

function Gallery({ list, index, kind, change, userId }) {
  const ref = useRef(null)
  const current = list[index]
  function move(step) {
    if (list[index + step]) change(list[index + step].id)
  }
  function run(name) {
    const action = handlers.get(current)?.[name]
    if (!action) return
    flushSync(() => change(null))
    action()
  }
  return createPortal(
    <ChatDialog className="studioViewer" dialogRef={ref} aria-label="Shared media"
      onCancel={() => change(null)} onClick={e => e.stopPropagation()}
      onPointerDown={e => e.stopPropagation()} onTouchStart={e => e.stopPropagation()}
      onKeyDown={e => {
        e.stopPropagation()
        if (e.target.tagName === 'VIDEO') return
        if (e.key === 'ArrowLeft') move(-1)
        if (e.key === 'ArrowRight') move(1)
      }}>
      <Slide key={current.id} item={current} kind={kind} userId={userId} run={run}
        close={() => change(null)} />
      {index > 0 && <Tool name="Previous" onClick={() => move(-1)} />}
      {index < list.length - 1 && <Tool name="Next" onClick={() => move(1)} />}
      <div className="film">
        <div aria-live="polite">{index + 1} / {list.length}</div>
        {list.length > 1 && <div className="frames">
          {list.map((m,i) => m.attachment.kind === 'image'
            ? <Thumbnail key={m.id} item={m} kind={kind} active={i === index}
                number={i+1} choose={() => change(m.id)} />
            : <button key={m.id} type="button" aria-current={i === index}
                aria-label={'View video ' + (i+1)} onClick={() => change(m.id)}>▶</button>)}
        </div>}
      </div>
    </ChatDialog>, document.body)
}

function Slide({ item, kind, userId, run, close }) {
  const key = `infinity:star:${userId}:${kind}:${item.id}`
  const [star, setStar] = useState(() => {
    try { return localStorage.getItem(key) === '1' } catch { return false }
  })
  function toggle() {
    try {
      if (star) localStorage.removeItem(key)
      else localStorage.setItem(key, '1')
    } catch { /* Private browsing */ }
    setStar(!star)
  }
  const [displayError, setError] = useState("")
  const stage = useRef(null)
  const image = useRef(null)
  const [retry, setRetry] = useState(0)

  const photo = item.attachment.kind === "image"
  const { url, error: failed, slow } = useChatMedia(kind, item, { eager: true, attempt: retry })
  const error = displayError || (failed ? "Unable to load media." : "")

  useEffect(() => {
    if (!photo || !url || error || !stage.current || !image.current) return
    return attachPhotoGestures(stage.current, image.current)
  }, [photo, url, error])

  const extension = {
    "image/jpeg": "jpg",
    "image/png": "png",
    "image/webp": "webp",
    "image/gif": "gif",
    "video/mp4": "mp4",
    "video/webm": "webm",
    "video/quicktime": "mov",
  }[item.attachment.mime] || "bin"

  return (
    <>
      <div className={photo ? "studioStage photo" : "studioStage"}
        ref={stage} tabIndex={photo && url && !error ? 0 : undefined}
        aria-label={photo ? "Photo. Pinch or double-click to zoom. Drag to pan." : undefined}>
        {error ? (
          <div role="alert" className="mvError">
            {error}

            <button
              type="button"
              onClick={() => {
                setError("")
                setRetry(value => value + 1)
              }}
            >
              Retry
            </button>
          </div>
        ) : !url ? (
          <div role="status" className="mvLoading">
            {slow ? "Loading…" : photo ? "Photo" : "Video"}
          </div>
        ) : photo ? (
          <img
            src={url}
            alt="Shared photo"
            draggable={false}
            ref={image}
            onError={() =>
              setError("Cannot display this photo.")
            }
          />
        ) : (
          <video
            src={url}
            controls
            playsInline
            preload="auto"
            onError={() =>
              setError("Cannot play this video format.")
            }
          />
        )}
      </div>

      <div className="studioBar">
        <div className="byline">
          <strong>{item.senderId === userId ? 'You' : item.sender}</strong>
          <small>{new Date(item.createdAt).toLocaleString()}</small>
        </div>
        <Tool name="Reply" onClick={() => run('Reply')} />
        <Tool name="Star" aria-pressed={star} label={star ? 'Unstar' : 'Star'} onClick={toggle} />
        <Tool name="Pin" label="Pin or unpin" onClick={() => run('Pin')} />
        <Tool name="React" onClick={() => run('React')} />
        <Tool name="Forward" onClick={() => run('Forward')} />
        {url && (
          <a
            href={url}
            download={`infinity-${kind}-${item.id}.${extension}`}
            title="Download"
            aria-label="Download media"
          >
            <svg
              width="18"
              height="18"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.7"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M12 3v12m-5-5 5 5 5-5" />
              <path d="M4 16v4h16v-4" />
            </svg>

          </a>
        )}
        <Tool name="More" onClick={() => run('More')} />
        <Tool name="Close" onClick={close} />
      </div>
    </>
  )
}
