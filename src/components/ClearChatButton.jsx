import { ChatDialog, activeChatEditor } from './ChatInteraction'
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

export default function ClearChatButton({ kind, conversationId, disabled, onClearChat, onCleared, onDelete }) {
  const ref = useRef(null)
  const triggerRef = useRef(null)
  const pending = useRef(false)
  const mounted = useRef(false)
  const [menu, setMenu] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [theme, setTheme] = useState(false)
  const menuRef = useRef(null)
  const [where, setWhere] = useState({})
  useEffect(() => {
    if (!menu) return
    function outside(e) {
      if (!triggerRef.current?.contains(e.target) && !menuRef.current?.contains(e.target)) setMenu(false)
    }
    function escape(e) {
      if (e.key === 'Escape') { setMenu(false); triggerRef.current?.focus({preventScroll:true}) }
    }
    document.addEventListener('pointerdown',outside,true)
    document.addEventListener('keydown',escape)
    return () => {
      document.removeEventListener('pointerdown',outside,true)
      document.removeEventListener('keydown',escape)
    }
  }, [menu])
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    mounted.current = true
    return () => { mounted.current = false }
  }, [])

  function close() {
    if (pending.current) return
    setOpen(false)
    setError('')
    if (!activeChatEditor()) triggerRef.current?.focus({ preventScroll: true })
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
        if (deleting) onDelete?.()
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
      aria-label="Chat options" title="Chat options" aria-expanded={menu}
      onClick={() => {
        const rect = triggerRef.current.getBoundingClientRect()
        setWhere({top:rect.bottom+6,left:Math.max(8,rect.right-200)})
        setMenu(!menu)
      }}>
      <svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
        {[5,12,19].map(y=><circle key={y} cx="12" cy={y} r="2"/>)}
      </svg>
    </button>
    {menu && createPortal(<div ref={menuRef} className="crystalOptions woi-message-action-menu" style={where}>
      {['Change theme','Clear chat','Delete chat'].map((label)=>
        <button type="button" key={label} className={label === 'Delete chat' ? "is-danger" : undefined} onClick={()=>{
          setMenu(false)
          setError('')
          setDeleting(label === 'Delete chat')
          setTheme(label === 'Change theme')
          setOpen(true)
        }}>{label}</button>)}
    </div>,document.body)}
    {open && createPortal(
      <ChatDialog dialogRef={ref} className="woiClearDialog" aria-label={theme ? "Change theme" : deleting ? "Delete chat" : "Clear chat"}
        onCancel={e => { e.preventDefault(); close() }}
        onClick={e => { if (e.target === ref.current) close() }}>
        <div className="woiClearCard">
          {theme ? <>
            <h2>Change theme</h2>
            <p>Walnut Crystal is active. More themes are coming soon.</p>
            <button type="button" className="crystalSound" onClick={close}>Done</button>
          </> : <>
          <div className="woiClearTitle">
            <div className="woiClearIcon"><Trash/></div>
            <h2>{deleting ? 'Delete chat?' : 'Clear chat?'}</h2>
          </div>
          <p>Remove this conversation's existing messages, photos, videos and voice recordings from your view. Other participants will keep their messages.</p>
          {deleting && <p>{kind === 'personal' ? 'This also hides the chat on this device until a new message arrives or you reopen it from Friends.' : 'This also closes the chat. You will remain a group member.'}</p>}
          <small>This action cannot be undone.</small>
          {error && <p className="woiClearError" role="alert">{error}</p>}
          <div className="woiClearActions">
            <button type="button" autoFocus={!activeChatEditor()} disabled={busy} onClick={close}>Cancel</button>
            <button type="button" className="woiClearConfirm" disabled={busy} onClick={confirm}>
              {busy ? 'Working…' : deleting ? 'Delete chat' : 'Clear chat'}
            </button>
          </div>
          </>}
        </div>
      </ChatDialog>, document.body)}
  </>
}
