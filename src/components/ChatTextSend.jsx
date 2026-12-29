import { useRef, useState } from 'react'
import Icon from './Icon'
import { keepComposerFocus } from './useChatViewport'

// Serialize text sends without locking the controlled textarea. Each job
// owns its destination and quoted text, never the next draft.
export function useTextOutbox(send, destination) {
  const queue = useRef([])
  const running = useRef(false)
  const [pending, setPending] = useState(false)
  const [failures, setFailures] = useState([])

  async function drain() {
    if (running.current) return
    running.current = true
    setPending(true)
    while (queue.current.length) {
      const job = queue.current.shift()
      let ok = false
      try {
        ok = await job.send(job.id, job.text)
      } catch {
        // Let the user decide whether to retry an unconfirmed send.
      }
      if (!ok) setFailures(list => [...list, job])
    }
    running.current = false
    setPending(false)
  }

  function enqueue(text, label) {
    queue.current.push({ send, id: destination, text, label })
    void drain()
  }

  const failed = failures.find(job => job.id === destination)
  function remove() {
    setFailures(list => list.filter(job => job !== failed))
  }

  const notice = failed && (
    <div className="woi-send-failure" role="alert">
      <span>Send unconfirmed — {failed.label}</span>
      <button type="button" onPointerDown={keepComposerFocus}
        onClick={() => { remove(); enqueue(failed.text, failed.label) }}>Retry</button>
      <button type="button" onPointerDown={keepComposerFocus}
        onClick={remove}>Dismiss</button>
    </div>
  )
  return { enqueue, pending, notice }
}

export function ChatSendButton({ disabled, label }) {
  const touch = useRef(null)
  function release(event) {
    const id = touch.current
    touch.current = null
    if (disabled || id == null || event.touches.length || !event.cancelable) return
    const point = Array.from(event.changedTouches).find(t => t.identifier === id)
    const button = event.currentTarget
    const rect = button.getBoundingClientRect()
    if (!point || point.clientX < rect.left || point.clientX > rect.right ||
        point.clientY < rect.top || point.clientY > rect.bottom) return
    // Submit during the tap, before Safari moves focus. Suppress the
    // compatibility click so it cannot send twice or hit the microphone.
    event.preventDefault()
    button.form?.requestSubmit(button)
  }

  return (
    <button type="submit" className="woi-send-button" aria-label={label}
      disabled={disabled}
      onPointerDown={keepComposerFocus}
      onMouseDown={keepComposerFocus}
      onTouchStart={event => {
        touch.current = event.touches.length === 1 ? event.touches[0].identifier : null
      }}
      onTouchCancel={() => { touch.current = null }}
      onTouchEnd={release}>
      <Icon name="send" size={24} />
    </button>
  )
}
