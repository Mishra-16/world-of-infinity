import { useCallback, useEffect, useRef } from 'react'

export default function useTyping(id, send, group = false) {
  const last = useRef(null)
  const timer = useRef()
  const stopTyping = useCallback(() => {
    clearTimeout(timer.current)
    if (last.current !== null) send?.(id, false, group)
    last.current = null
  }, [send, id, group])

  useEffect(() => {
    const outside = event => {
      if (!event.target.closest?.('.woi-message-textarea')) stopTyping()
    }
    window.addEventListener('blur', stopTyping)
    document.addEventListener('visibilitychange', stopTyping)
    document.addEventListener('pointerdown', outside, true)
    return () => {
      window.removeEventListener('blur', stopTyping)
      document.removeEventListener('visibilitychange', stopTyping)
      document.removeEventListener('pointerdown', outside, true)
      stopTyping()
    }
  }, [stopTyping])

  function typing(value) {
    if (!id || !value.trim()) return stopTyping()
    const now = performance.now()
    if (last.current === null || now - last.current >= 650) {
      if (send?.(id, true, group)) last.current = now
    }
    clearTimeout(timer.current)
    timer.current = setTimeout(stopTyping, 950)
  }
  return {typing, stopTyping}
}
