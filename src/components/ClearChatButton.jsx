import preview from "../assets/scene-preview.webp"
import { shades } from './chatScene'
import { ChatDialog, activeChatEditor } from './ChatInteraction'
import { useLayoutEffect, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import './ClearChatButton.css'

function Trash() {
  return <svg viewBox="0 0 24 24" width="19" height="19" fill="none"
    stroke="currentColor" strokeWidth="1.65" strokeLinecap="round"
    strokeLinejoin="round" aria-hidden="true">
    <path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5M14 11v5"/>
  </svg>
}

export default function ClearChatButton({ userId, kind, conversationId, disabled, onClearChat, onCleared, onDelete }) {
  useEffect(() => {
    const thumbnail = new Image()
    thumbnail.src = preview
  }, [])
  const ref = useRef(null)
  const triggerRef = useRef(null)
  const storageKey = `infinity:scene:${userId}:${kind}:${conversationId}`
  const [tone, setTone] = useState(() => {
    try {
      const name = localStorage.getItem(storageKey)
      if (Object.hasOwn(shades, name)) return name
    } catch { /* Private browsing */ }
    return 'Walnut'
  })
  const [savedTone, setSavedTone] = useState(tone)
  useLayoutEffect(() => {
    const scene = triggerRef.current?.closest('.woi-chat-window')?.querySelector('.crystalScene')
    if (!scene || tone === 'Walnut') return
    scene.style.setProperty('--tint', shades[tone] + 'deg')
    scene.classList.add('tinted')
    return () => {
      scene.classList.remove('tinted')
      scene.style.removeProperty('--tint')
    }
  }, [tone, storageKey])
  const pending = useRef(false)
  const mounted = useRef(false)
  const [selection, setSelection] = useState(null)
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
    setTone(savedTone)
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
      aria-label="Chat options" aria-expanded={menu}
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
      {['Chat theme','Clear chat','Delete chat'].map((label)=>
        <button type="button" key={label} data-current={label === selection?.label && selection.key === storageKey} className={label === 'Delete chat' ? "is-danger" : undefined} onClick={()=>{
          if (label !== 'Delete chat') setSelection({label, key: storageKey})
          setMenu(false)
          setError('')
          setDeleting(label === 'Delete chat')
          setTheme(label === 'Chat theme')
          setOpen(true)
        }}>{label}</button>)}
    </div>,document.body)}
    {open && createPortal(
      <ChatDialog dialogRef={ref} className="woiClearDialog" aria-label={theme ? "Chat theme" : deleting ? "Delete chat" : "Clear chat"}
        onCancel={e => { e.preventDefault(); close() }}
        onClick={e => { if (e.target === ref.current) close() }}>
        <div className={theme ? "sceneCard" : "woiClearCard"}>
          {theme ? <>
            <button data-dismiss="" className="sceneExit" type="button" aria-label="Close chat theme" onClick={close}>×</button>
            <h2>Chat theme</h2>
            <p>Choose a crystal background for this chat on this device.</p>
            <div className="sceneGrid">
              {Object.entries(shades).map(([name, angle]) =>
                <button key={name} type="button" aria-pressed={tone === name} onClick={() => setTone(name)}>
                  <img src={preview} alt="" loading="eager" style={{filter: angle ? `brightness(1.19) contrast(1.08) saturate(1.28) hue-rotate(${angle}deg)` : "brightness(1.34)"}} />
                  {tone === name && '✓ '}{name}
                </button>)}
            </div>
            <button type="button" className="sceneDone" onClick={() => {
              setSavedTone(tone)
              try { localStorage.setItem(storageKey, tone) } catch { /* Session only */ }
              setOpen(false)
              triggerRef.current?.focus({preventScroll:true})
            }}>Done</button>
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
            <button data-dismiss="" type="button" autoFocus={!activeChatEditor()} disabled={busy} onClick={close}>Cancel</button>
            <button type="button" className="woiClearConfirm" data-delete={deleting} disabled={busy} onClick={confirm}>
              {busy ? 'Working…' : deleting ? 'Delete chat' : 'Clear chat'}
            </button>
          </div>
          </>}
        </div>
      </ChatDialog>, document.body)}
  </>
}
