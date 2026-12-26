import { useEffect, useRef, useState } from "react"
import { messageAttachmentAPI } from "../services/api"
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
        onClick={e => {
          if (e.target.tagName === "IMG") open()
        }}
      >
        {children}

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

  useEffect(() => {
    const dialog = ref.current
    dialog.showModal()

    return () => dialog.close()
  }, [])

  function move(direction) {
    const next = list[index + direction]

    if (next) change(next.id)
  }

  const current = list[index]

  return (
    <dialog
      className="mvGlass"
      ref={ref}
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
    </dialog>
  )
}

function Slide({ item, kind }) {
  const [url, setUrl] = useState("")
  const [error, setError] = useState("")
  const [zoom, setZoom] = useState(1)
  const [retry, setRetry] = useState(0)

  const photo = item.attachment.kind === "image"

  const extension = {
    "image/jpeg": "jpg",
    "image/png": "png",
    "image/webp": "webp",
    "image/gif": "gif",
    "video/mp4": "mp4",
    "video/webm": "webm",
    "video/quicktime": "mov",
  }[item.attachment.mime] || "bin"

  useEffect(() => {
    const controller = new AbortController()

    let localUrl

    messageAttachmentAPI
      .get(kind, item.id, {
        signal: controller.signal,
      })
      .then(blob => {
        if (controller.signal.aborted) return

        localUrl = URL.createObjectURL(blob)
        setUrl(localUrl)
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setError("Unable to load media.")
        }
      })

    return () => {
      controller.abort()

      if (localUrl) {
        URL.revokeObjectURL(localUrl)
      }
    }
  }, [kind, item.id, retry])

  return (
    <>
      <div className="mvStage">
        {error ? (
          <div role="alert" className="mvError">
            {error}

            <button
              type="button"
              onClick={() => {
                setUrl("")
                setError("")
                setRetry(value => value + 1)
              }}
            >
              Retry
            </button>
          </div>
        ) : !url ? (
          <div role="status" className="mvLoading">
            Loading…
          </div>
        ) : photo ? (
          <img
            src={url}
            alt="Shared photo"
            draggable={false}
            style={{
              width: `${zoom * 100}%`,
              height: `${zoom * 100}%`,
            }}
            onDoubleClick={() =>
              setZoom(value => value === 1 ? 2 : 1)
            }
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
        {photo && (
          <>
            <button
              type="button"
              aria-label="Zoom out"
              disabled={zoom <= 1}
              onClick={() => setZoom(zoom - 0.5)}
            >
              −
            </button>

            <button
              type="button"
              aria-label="Reset zoom"
              onClick={() => setZoom(1)}
            >
              {zoom * 100}%
            </button>

            <button
              type="button"
              aria-label="Zoom in"
              disabled={zoom >= 4}
              onClick={() => setZoom(zoom + 0.5)}
            >
              +
            </button>
          </>
        )}

        {url && (
          <a
            href={url}
            download={`infinity-${kind}-${item.id}.${extension}`}
            className="mvDownload"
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