import { useChatMedia } from './useChatMedia'
import { attachPhotoGestures } from './photoGestures'
import { ChatDialog } from './ChatInteraction'
import { useEffect, useRef, useState } from "react"
import "./MediaViewer.css"

export default function MediaViewer({
  item,
  messages,
  kind,
  children,
  disabled = false,
}) {
  const [id, setId] = useState(null)
  const trigger = useRef(null)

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
        <Gallery
          list={list}
          index={index}
          kind={kind}
          change={setId}
        />
      )}
    </>
  )
}

function Gallery({ list, index, kind, change }) {
  const ref = useRef(null)

  function move(direction) {
    const next = list[index + direction]

    if (next) change(next.id)
  }

  const current = list[index]

  return (
    <ChatDialog
      className="mvGlass"
      dialogRef={ref}
      aria-label="Shared media"
      onCancel={() => change(null)}
      onClick={e => {
        e.stopPropagation()

        if (e.target === ref.current) {
          change(null)
        }
      }}
      onKeyDown={e => {
        e.stopPropagation()

        if (e.target.tagName === "VIDEO") return

        if (e.key === "ArrowLeft") move(-1)
        if (e.key === "ArrowRight") move(1)
      }}
    >
      <div className="mvPanel">
        <div className="mvRow mvHeader">
          <button
            type="button"
            aria-label="Previous media"
            disabled={index === 0}
            onClick={() => move(-1)}
          >
            ‹
          </button>

          <span aria-live="polite">
            {current.attachment.kind === "image"
              ? "Photo"
              : "Video"}
            {" · "}
            {index + 1} / {list.length}
          </span>

          <button
            type="button"
            aria-label="Next media"
            disabled={index === list.length - 1}
            onClick={() => move(1)}
          >
            ›
          </button>

          <button
            type="button"
            aria-label="Close viewer"
            onClick={() => change(null)}
          >
            ×
          </button>
        </div>

        <Slide
          key={kind + current.id}
          item={current}
          kind={kind}
        />
      </div>
    </ChatDialog>
  )
}

function Slide({ item, kind }) {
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
      <div className={photo && url && !error ? "mvStage mvPhoto" : "mvStage"}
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

      <div className="mvRow mvFooter">
        {url && (
          <a
            href={url}
            download={`infinity-${kind}-${item.id}.${extension}`}
            className="mvDownload"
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

            Download
          </a>
        )}
      </div>
    </>
  )
}