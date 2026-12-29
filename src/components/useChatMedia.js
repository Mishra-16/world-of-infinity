import { useLayoutEffect, useState } from 'react'
import { getSession } from '../services/session'
import { messageAttachmentAPI } from '../services/api'
import { loadChatMedia, readChatMedia, retainChatMediaURL } from '../services/chatMediaCache'

export function useChatMedia(chat, item, { eager = false, viewportRef, attempt = 0 } = {}) {
  const [url, setUrl] = useState('')
  const [error, setError] = useState(false)
  const [slow, setSlow] = useState(false)
  const type = item.attachment.kind

  // On a warm open, install the shared URL before the browser paints.
  // Only the cold network path waits for a promise.
  useLayoutEffect(() => {
    const controller = new AbortController()
    const userId = getSession()?.user?.id
    let resource
    let observer
    let timer
    function install(blob) {
      if (controller.signal.aborted) return
      resource = retainChatMediaURL(blob)
      setUrl(resource.url)
      setSlow(false)
      clearTimeout(timer)
    }
    function fail() {
      if (!controller.signal.aborted) {
        clearTimeout(timer)
        setSlow(false)
        setError(true)
      }
    }
    function load() {
      if (controller.signal.aborted) return
      timer = setTimeout(() => setSlow(true), 500)
      loadChatMedia(userId, chat, item.id, type, controller.signal,
        messageAttachmentAPI.get, attempt > 0).then(install).catch(fail)
    }

    setUrl('')
    setError(false)
    setSlow(false)
    const hit = !attempt && readChatMedia(userId, chat, item.id, type)
    if (hit) install(hit)
    else if (attempt || eager || !viewportRef?.current || !window.IntersectionObserver) load()
    else {
      observer = new IntersectionObserver(entries => {
        if (entries.some(entry => entry.isIntersecting)) {
          observer.disconnect()
          load()
        }
      }, { root: viewportRef.current.closest('.woi-chat-history'), rootMargin: type === 'video' ? '240px 0px' : '600px 0px' })
      observer.observe(viewportRef.current)
    }
    return () => {
      controller.abort()
      clearTimeout(timer)
      observer?.disconnect()
      resource?.release()
    }
  }, [chat, item.id, type, attempt, eager, viewportRef])

  return { url, error, slow }
}
