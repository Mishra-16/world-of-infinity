import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import './ClearChatButton.css'

function Trash() {
  return <svg viewBox="0 0 24 24" width="19" height="19" fill="none"
    stroke="currentColor" strokeWidth="1.65" strokeLinecap="round"
    strokeLinejoin="round" aria-hidden="true">
    <path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5M14 11v5"/>
  </svg>
}

export default function ClearChatButton({ kind, conversationId, disabled, onClearChat, onCleared }) {
  const ref = useRef(null)
  const triggerRef = useRef(null)
  const pending = useRef(false)
  const mounted = useRef(false)
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    mounted.current = true
    return () => { mounted.current = false }
  }, [])

  useEffect(() => {
    if (!open) return
    const dialog = ref.current
    if (!dialog?.open) dialog?.showModal()
    return () => { if (dialog?.open) dialog.close() }
  }, [open])

  function close() {
    if (pending.current) return
    setOpen(false)
    setError('')
    triggerRef.current?.focus({ preventScroll: true })
  }

  async function confirm() {
    if (pending.current) return
    pending.current = true
    setBusy(true)
    setError('')
    try {
      await onClearChat(kind, conversationId)
      if (mounted.current) {
        onCleared?.()
        setOpen(false)
      }
    } catch (e) {
      if (mounted.current) setError(e.message || 'Unable to clear this chat. Try again.')
    } finally {
      pending.current = false
      if (mounted.current) setBusy(false)
    }
  }

  return <>
    <button ref={triggerRef} type="button" className="woiClearTrigger"
      disabled={disabled || !onClearChat}
      aria-label="Clear chat" title="Clear chat"
      onClick={() => { setError(''); setOpen(true) }}>
      <Trash/>
    </button>
    {open && createPortal(
      <dialog ref={ref} className="woiClearDialog" aria-label="Clear chat"
        onCancel={e => { e.preventDefault(); close() }}
        onClick={e => { if (e.target === ref.current) close() }}>
        <div className="woiClearCard">
          <div className="woiClearTitle">
            <div className="woiClearIcon"><Trash/></div>
            <h2>Clear chat?</h2>
          </div>
          <p>Remove this conversation's existing messages, photos, videos and voice recordings from your view. Other participants will keep their messages.</p>
          <small>This action cannot be undone.</small>
          {error && <p className="woiClearError" role="alert">{error}</p>}
          <div className="woiClearActions">
            <button type="button" autoFocus disabled={busy} onClick={close}>Cancel</button>
            <button type="button" className="woiClearConfirm" disabled={busy} onClick={confirm}>
              {busy ? 'Clearing…' : 'Clear chat'}
            </button>
          </div>
        </div>
      </dialog>, document.body)}
  </>
}
