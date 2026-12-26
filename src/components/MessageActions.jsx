import './MediaLayout.css'
import { copyChatPhoto } from './chatClipboard'
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { messageAttachmentAPI } from '../services/api'
import Icon from './Icon'
import catalog from '../assets/emoji-catalog.json'
import './MessageActions.css'
import MediaViewer from "./MediaViewer"

const quick = ['👍', '❤️', '😂', '😮', '😢', '🙏']
const icons = ['😀', '👋', '🐶', '🍎', '🚗', '⚽', '💡', '❤️', '🏳️']
const groups = Object.entries(catalog.groups)
const allEmojis = groups.flatMap(([, values]) => values)

function ReactionPicker({ onPick, disabled }) {
  const [category, setCategory] = useState(groups[0][0])
  const [query, setQuery] = useState('')
  const gridRef = useRef(null)
  const results = useMemo(() => {
    const term = query.trim().toLowerCase()
    return term
      ? allEmojis.filter(([emoji, name]) => name.toLowerCase().includes(term) || emoji.includes(term))
      : catalog.groups[category]
  }, [category, query])

  useEffect(() => {
    if (gridRef.current) gridRef.current.scrollTop = 0
  }, [category, query])

  return (
    <>
      <div className="woi-reaction-search">
        <Icon name="search" size={19} />
        <input type="search" aria-label="Search reactions" placeholder="Search emojis..." value={query}
          onChange={e => setQuery(e.target.value)} />
        {query && <button type="button" aria-label="Clear search" onClick={() => setQuery('')}>×</button>}
      </div>
      <div className="woi-reaction-categories">
        {groups.map(([name], i) => (
          <button type="button" key={name} title={name} aria-label={name}
            aria-pressed={!query && category === name}
            onClick={() => { setCategory(name); setQuery('') }}>{icons[i]}</button>
        ))}
      </div>
      <div className="woi-reaction-grid" ref={gridRef}>
        {results.map(([emoji, name]) => (
          <button type="button" key={emoji} title={name} aria-label={name}
            disabled={disabled} onClick={() => onPick(emoji)}>{emoji}</button>
        ))}
      </div>
      {!results.length && <p>No emojis found.</p>}
    </>
  )
}

function ActionIcon({ name }) {
  const paths = {
    reply: <path d="M9 6 3 12l6 6M3 12h11a6 6 0 0 1 6 6"/>,
    layoutPhoto: <><rect x="3" y="4" width="18" height="16" rx="3"/><circle cx="8" cy="9" r="1.5"/><path d="m4 17 5-5 3 3 3-3 5 5"/></>,
    copy: <><rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2"/></>,
    react: <><circle cx="12" cy="12" r="9"/><path d="M8 14a4 4 0 0 0 8 0M9 9h.01M15 9h.01"/></>,
    forward: <path d="m15 6 6 6-6 6m6-6H10a6 6 0 0 0-6 6"/>,
    edit: <><path d="m14 5 5 5M4 20l1-5L16 4a2 2 0 0 1 4 4L9 19z"/></>,
    delete: <><path d="M3 6h18M9 6V3h6v3M5 6l1 14h12l1-14M10 10v6M14 10v6"/></>,
    pin: <><path d="m15 3 6 6-4 1-4 4v4l-2 2-3-5-5-3 2-2h4l4-4z"/><path d="m8 16-5 5"/></>,
    arrow: <path d="m6 9 6 6 6-6"/>,
  }
  return <svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="currentColor"
    strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{paths[name]}</svg>
}

export function splitReply(value) {
  const text = typeof value === 'string' ? value : ''
  const separator = text.indexOf('\n\n')
  const head = separator >= 0 ? text.slice(0, separator) : ''
  const body = separator >= 0 ? text.slice(separator + 2) : ''
  if (head.startsWith('↪ [reply:') && head.endsWith(']') && body) {
    try {
      const data = JSON.parse(head.slice('↪ [reply:'.length, -1))
      if (typeof data.text === 'string' && data.text && typeof data.sender === 'string') {
        return { quote: data.text, originalId: data.originalId, sender: data.sender, senderId: data.senderId,
          body, prefix: head + '\n\n' }
      }
    } catch { /* Treat malformed metadata as ordinary text. */ }
  }
  if (/^↪ [^\n]{1,180}$/.test(head) && body && !head.startsWith('↪ [reply:')) {
    return { quote: head.slice(2), sender: 'Quoted message', body, prefix: head + '\n\n' }
  }
  return { quote: '', sender: '', body: text, prefix: '' }
}


function woiOriginalJump(card, parts) {
  const history = card.closest('.woi-chat-history')
  const source = card.closest('.woi-message-bubble')
  if (!history || !source || !/^[1-9]\d*$/.test(String(parts.originalId))) return false
  const rows = history.querySelectorAll('.woi-message-bubble[data-original-key]')
  const target = Array.from(rows).find(row =>
    row.dataset.originalKey === String(parts.originalId) &&
    row.dataset.authorKey === String(parts.senderId) &&
    (row.compareDocumentPosition(source) & Node.DOCUMENT_POSITION_FOLLOWING)
  )
  if (!target) return false
  const box = history.getBoundingClientRect()
  const rect = target.getBoundingClientRect()
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  history.scrollTo({
    top: history.scrollTop + rect.top - box.top -
      Math.max(0, (history.clientHeight - rect.height) / 2),
    behavior: reduced ? 'instant' : 'smooth'
  })
  target.animate([
    { outline: '2px solid #82ffdb', outlineOffset: '3px' },
    { outline: '2px solid #82ffdb', outlineOffset: '3px', offset: 0.7 },
    { outline: '2px solid transparent', outlineOffset: '3px' }
  ], { duration: 1900, easing: reduced ? 'steps(1, end)' : 'ease-out' })
  return true
}

function QuoteCard({ parts, userId, jump = false }) {
  const [notice, setNotice] = useState('')
  const timer = useRef(null)
  useEffect(() => () => clearTimeout(timer.current), [])
  function visit(event) {
    event.stopPropagation()
    clearTimeout(timer.current)
    if (woiOriginalJump(event.currentTarget, parts)) {
      setNotice('')
      return
    }
    setNotice(parts.originalId ? 'Original unavailable in this chat' : 'Older reply · no message link')
    timer.current = setTimeout(() => setNotice(''), 2600)
  }

  if (!parts.quote) return null

  if (!parts.originalId) {
    jump = false
  }
  return (
    <div className="woi-quote-card"
      role={jump ? 'button' : undefined}
      tabIndex={jump ? 0 : undefined}
      title={jump ? 'Go to original message' : undefined}
      onClick={jump ? visit : undefined}
      onKeyDown={jump ? event => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault()
          visit(event)
        }
      } : undefined}>
      <strong>{parts.senderId != null && String(parts.senderId) === String(userId) ? 'You' : parts.sender || 'Quoted message'}</strong>
      <span>{parts.quote}</span>
      {notice && <small role="status">{notice}</small>}
    </div>
  )
}

export function useReplyDraft(conversationId) {
  const [reply, setReply] = useState(null)
  const active = reply?.conversationId === conversationId ? reply : null
  const quote = active?.text || ''
  const prefix = quote ? '↪ [reply:' + JSON.stringify({
    originalId: active.originalId, senderId: active.senderId, sender: active.sender, text: quote,
  }) + ']\n\n' : ''
  return {
    quote, prefix, sender: active?.label || '',
    select: (item, userId) => setReply({
      conversationId, originalId: item.id,
      senderId: item.senderId,
      sender: String(item.sender || 'Message').slice(0, 150),
      label: String(item.senderId) === String(userId) ? 'You' : item.sender || 'Message',
      text: (splitReply(item.text).body || item.mediaLabel || '').replace(/\s+/g, ' ').trim().slice(0, 180),
    }),
    clear: () => setReply(null),
  }
}

export function ReplyPreview({ reply }) {
  if (!reply.quote) return null
  return (
    <div className="woi-reply-preview woi-reply-composer-card">
      <div>
        <strong>{reply.sender}</strong>
        <p>{reply.quote}</p>
      </div>
      <button type="button" onClick={reply.clear} aria-label="Cancel reply"><Icon name="close" size={20}/></button>
    </div>
  )
}

export default function MessageActions({
  messages = [],
  kind,
  item, userId, onAction, onReply, forwardTargets = [], onForward, forwardSelection, pinState, children,
}) {
  const [mode, setMode] = useState('')
  const [draft, setDraft] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [targetKey, setTargetKey] = useState('')
  const [recipientQuery, setRecipientQuery] = useState('')
  const [editPrefix, setEditPrefix] = useState('')
  const [pinDuration, setPinDuration] = useState('7d')
  const [now, setNow] = useState(Date.now)
  const buttonRef = useRef(null)
  const face = useRef(null)
  const panelRef = useRef(null)
  const backdropRef = useRef(null)
  const pendingRef = useRef(false)
  const own = item.senderId === userId
  const age = now - Date.parse(item.createdAt)
  const available = !item.deletedAt
  const selecting = Boolean(forwardSelection?.active)
  const selected = selecting && forwardSelection.selectedIds.includes(item.id)
  const canEdit = own && available && age >= 0 && age < 15 * 60000
  const canDeleteEveryone = own && available && age >= 0 && age < 60 * 60000
  const centered = ['delete', 'forward', 'edit', 'pin', 'unpin'].includes(mode)
  const messageParts = splitReply(item.text)
  const myReaction = item.reactions?.find(r => r.user_id === userId)?.emoji
  const counts = new Map()
  for (const { emoji } of item.reactions || []) {
    counts.set(emoji, (counts.get(emoji) || 0) + 1)
  }

  function open(next = 'menu') {
    setNow(Date.now())
    setError('')
    setMode(next)
  }

  function close(restore = false) {
    setMode('')
    if (restore) buttonRef.current?.focus({ preventScroll: true })
  }

  useEffect(() => {
    if (!mode) return
    const timer = setInterval(() => setNow(Date.now()), 1000)
    function outside(e) {
      if (pendingRef.current || centered) return
      if (!face.current?.contains(e.target) && !panelRef.current?.contains(e.target) && !buttonRef.current?.contains(e.target)) {
        setMode('')
      }
    }
    function keyboard(e) {
      if (e.key === 'Escape' && !pendingRef.current) {
        setMode('')
        buttonRef.current?.focus({ preventScroll: true })
      }
      if (e.key === 'Tab') {
        const controls = Array.from(panelRef.current?.querySelectorAll(
          'button:not(:disabled), input:not(:disabled), textarea:not(:disabled), select:not(:disabled)'
        ) || [])
        if (!controls.length) return
        const first = controls[0], last = controls[controls.length - 1]
        if (e.shiftKey && (document.activeElement === first || !panelRef.current?.contains(document.activeElement))) {
          e.preventDefault(); last.focus()
        } else if (!e.shiftKey && (document.activeElement === last || !panelRef.current?.contains(document.activeElement))) {
          e.preventDefault(); first.focus()
        }
      }
    }
    document.addEventListener('pointerdown', outside)
    document.addEventListener('keydown', keyboard)
    return () => {
      clearInterval(timer)
      document.removeEventListener('pointerdown', outside)
      document.removeEventListener('keydown', keyboard)
    }
  }, [mode, centered])

  // Reuse the original search capsule artwork, even inside a body portal.
  useLayoutEffect(() => {
    if (!mode || !panelRef.current) return
    const dashboard = buttonRef.current?.closest('.woi-dashboard')
    if (dashboard) {
      const styles = getComputedStyle(dashboard)
      for (const property of ['--search-normal', '--search-hover', '--search-focus']) {
        const value = styles.getPropertyValue(property)
        if (value.trim()) panelRef.current.style.setProperty(property, value)
      }
    }
    if (!centered || !backdropRef.current) return
    const backdrop = backdropRef.current
    const viewport = window.visualViewport
    function resize() {
      if (!viewport) return
      backdrop.style.top = viewport.offsetTop + 'px'
      backdrop.style.left = viewport.offsetLeft + 'px'
      backdrop.style.width = viewport.width + 'px'
      backdrop.style.height = viewport.height + 'px'
      backdrop.style.setProperty('--woi-dialog-height', viewport.height + 'px')
    }
    resize()
    viewport?.addEventListener('resize', resize)
    viewport?.addEventListener('scroll', resize)
    return () => {
      viewport?.removeEventListener('resize', resize)
      viewport?.removeEventListener('scroll', resize)
    }
  }, [mode, centered])

  useLayoutEffect(() => {
    if (!mode || centered || !panelRef.current || !buttonRef.current) return
    function position() {
      const panel = panelRef.current
      const anchor = (
        mode === 'quick'
          ? face.current
          : buttonRef.current
      )?.getBoundingClientRect()
      if (!panel || !anchor) return
      const viewport = window.visualViewport
      const x = viewport?.offsetLeft || 0
      const y = viewport?.offsetTop || 0
      const right = x + (viewport?.width || window.innerWidth)
      const bottom = y + (viewport?.height || window.innerHeight)
      panel.style.maxHeight = Math.max(110, bottom - y - 16) + 'px'
      const { offsetWidth: w, offsetHeight: h } = panel
      const left = own ? anchor.right - w : anchor.left
      const top = anchor.top - h - 8 >= y + 8 ? anchor.top - h - 8 : anchor.bottom + 8
      panel.style.left = Math.max(x + 8, Math.min(left, right - w - 8)) + 'px'
      panel.style.top = Math.max(y + 8, Math.min(top, bottom - h - 8)) + 'px'
    }
    position()
    const observer = new ResizeObserver(position)
    observer.observe(panelRef.current)
    window.addEventListener('resize', position)
    window.addEventListener('scroll', position, true)
    window.visualViewport?.addEventListener('resize', position)
    window.visualViewport?.addEventListener('scroll', position)
    return () => {
      observer.disconnect()
      window.removeEventListener('resize', position)
      window.removeEventListener('scroll', position, true)
      window.visualViewport?.removeEventListener('resize', position)
      window.visualViewport?.removeEventListener('scroll', position)
    }
  }, [mode, own, centered])

  useEffect(() => {
    if (mode) panelRef.current?.focus({ preventScroll: true })
  }, [mode])

  async function perform(operation) {
    if (pendingRef.current) return
    pendingRef.current = true
    setBusy(true)
    setError('')
    try {
      await operation()
      close()
    } catch (e) {
      setError(e.message || 'Unable to complete this action.')
    } finally {
      pendingRef.current = false
      setBusy(false)
    }
  }
  function run(payload) { return perform(() => onAction(item.id, payload)) }
  function react(emoji) { return run({ action: 'react', emoji: myReaction === emoji ? null : emoji }) }


  const swipe = useRef(null)
  const blockTap = useRef(0)
  const swipeOK = available && onReply && !mode && !busy && !selecting

  function startSwipe(e) {
    if (!e.isPrimary || e.button !== 0) return
    blockTap.current = 0
    if (!swipeOK || e.target.closest(
      'button,a,input,textarea,select,video,audio,dialog,[role="button"],[contenteditable]'
    )) return
    if (window.getSelection()?.toString()) return
    swipe.current = {
      id: e.pointerId, x: e.clientX, y: e.clientY,
      active: false, message: item.id
    }
  }

  function moveSwipe(e) {
    const s = swipe.current
    if (!s || s.id !== e.pointerId) return
    const dx = e.clientX - s.x
    const dy = Math.abs(e.clientY - s.y)
    const el = e.currentTarget
    if (!s.active) {
      if (Math.max(Math.abs(dx), dy) < 9) return
      if (dx < 1.4 * dy || dx < 0 || !swipeOK) {
        swipe.current = null
        return
      }
      s.active = true
      el.setPointerCapture(s.id)
      el.classList.add('woiDragging')
    }
    el.style.setProperty('--pull', Math.max(0, Math.min(dx, 72)) + 'px')
    el.classList.toggle('woiReady', dx >= 54)
  }

  function endSwipe(e) {
    const s = swipe.current
    if (!s || s.id !== e.pointerId) return
    swipe.current = null
    if (!s.active) return
    const el = e.currentTarget
    el.classList.remove('woiDragging', 'woiReady')
    el.style.removeProperty('--pull')
    blockTap.current = Date.now() + 400
    if (swipeOK && s.message === item.id && e.type === 'pointerup'
        && e.clientX - s.x >= 54) reply()
  }

  function reply() {
    onReply(item, userId)
    close()
    const field = buttonRef.current?.closest('.woi-chats')?.querySelector('.woi-message-textarea')
    field?.focus({ preventScroll: true })
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(messageParts.body)
      setMode('copied')
    } catch {
      setError('Unable to copy. Please copy the message text manually.')
    }
  }

  function option(name, label, handler, danger = false) {
    return <button type="button" className={'woi-action-option' + (danger ? ' is-danger' : '')}
      disabled={busy} onClick={handler}><ActionIcon name={name}/><span>{label}</span></button>
  }

  const target = forwardTargets.find(t => t.kind + ':' + t.id === targetKey)
  const visibleTargets = forwardTargets.filter(t =>
    (t.label + ' ' + (t.kind === 'group' ? 'group' : 'friend')).toLowerCase()
      .includes(recipientQuery.trim().toLowerCase())
  )
  const content = mode && (
    <section ref={panelRef} tabIndex={-1}
      className={'woi-message-action-menu woi-action-' + mode + (centered ? ' woi-centered-action' : '')}
      role="dialog" aria-modal={centered ? true : undefined}
      aria-label={mode === 'delete' ? 'Confirm deletion' : mode === 'forward' ? 'Forward message' : mode === 'edit' ? 'Edit message' : mode === 'pin' ? 'Pin message' : mode === 'unpin' ? 'Unpin message' : 'Message actions'}
      onClick={e => e.stopPropagation()} onContextMenu={e => e.stopPropagation()}>
      {mode === 'quick' && available && (
        <>
          {available && <div className="woi-quick-reactions">
          {quick.map(emoji => <button type="button" key={emoji} aria-pressed={emoji === myReaction}
            aria-label={'React ' + emoji} disabled={busy} onClick={() => react(emoji)}>{emoji}</button>)}
          <button type="button" aria-label="More reactions" disabled={busy} onClick={() => open('picker')}>+</button>
        </div>}
        </>
      )}

      {mode === 'menu' && <>
        {available && <div className="woi-quick-reactions">
          {quick.map(emoji => <button type="button" key={emoji} aria-pressed={emoji === myReaction}
            aria-label={'React ' + emoji} disabled={busy} onClick={() => react(emoji)}>{emoji}</button>)}
          <button type="button" aria-label="More reactions" disabled={busy} onClick={() => open('picker')}>+</button>
        </div>}
        <div className="woi-action-list">
          {available && <>
            {onReply && option('reply', 'Reply', reply)}
            {(!item.attachment || messageParts.body?.trim()) && option('copy', item.attachment ? 'Copy caption' : 'Copy', copy)}
            {item.attachment?.kind === 'image' && !item.hidden && !item.deletedAt &&
              option('layoutPhoto', 'Copy photo', async () => {
                setError('')
                setBusy(true)
                try {
                  await copyChatPhoto(kind, item.id)
                  setMode('photoCopied')
                } catch {
                  setError('Cannot copy photo. Use HTTPS or localhost, allow clipboard access, or download the photo.')
                } finally {
                  setBusy(false)
                }
              })}
            {option('react', 'React', () => open('picker'))}
            {onForward && option('forward', 'Forward', () => {
              if (forwardSelection) {
                close()
                forwardSelection.start(item.id)
              } else {
                setTargetKey(''); setRecipientQuery(''); open('forward')
              }
            })}
            {pinState && option('pin', pinState.pin?.message_id === item.id ? 'Unpin' : 'Pin', () => { setPinDuration('7d'); open(pinState.pin?.message_id === item.id ? 'unpin' : 'pin') })}
            {canEdit && option('edit', 'Edit message', () => { setDraft(messageParts.body); setEditPrefix(messageParts.prefix); open('edit') })}
          </>}
          {option('delete', 'Delete', () => open('delete'), true)}
        </div>
      </>}

      {mode === 'picker' && <>
        <div className="woi-action-heading"><strong>Choose reaction</strong>
          <button type="button" disabled={busy} onClick={() => open()} aria-label="Back to actions">×</button>
        </div>
        <ReactionPicker disabled={busy || !available} onPick={react}/>
      </>}

      {mode === 'edit' && (
        <>
          <header className="woi-action-header">
            <div className="woi-action-gem"><ActionIcon name="edit" /></div>
            <h3>Edit message</h3>
            <button type="button" className="woi-action-close" disabled={busy}
              aria-label="Cancel editing" onClick={() => close(true)}><Icon name="close" size={20}/></button>
          </header>

          <div className="woi-edit-preview">
            <div className="woi-edit-preview-bubble">
              <QuoteCard parts={messageParts} userId={userId}/>
              <p>{messageParts.body}</p>
              <small>{item.time}</small>
            </div>
          </div>
          <div className="woi-edit-composer">
            <textarea aria-label="Edit message" maxLength={Math.max(0, 2000 - editPrefix.length)}
              value={draft} disabled={busy || !canEdit} onChange={e => setDraft(e.target.value)}
              rows={2}/>
            <button type="button" className="woi-edit-save" aria-label="Save changes"
              disabled={busy || !canEdit || !draft.trim() || draft.trim() === messageParts.body || draft.trim().length + editPrefix.length > 2000}
              onClick={() => run({action: 'edit', content: editPrefix + draft.trim()})}>✓</button>
          </div>
          <small className="woi-edit-counter">{editPrefix.length + draft.length}/2000</small>
          {!canEdit && <p className="woi-action-error">Editing time has expired.</p>}
        </>
      )}

      {(mode === 'pin' || mode === 'unpin') && (
        <>
          <header className="woi-action-header">
            <div className="woi-action-gem"><ActionIcon name="pin"/></div>
            <h3>{mode === 'pin' ? 'Pin message' : 'Unpin message?'}</h3>
            <button type="button" className="woi-action-close" disabled={busy}
              aria-label="Close" onClick={() => close(true)}><Icon name="close" size={20}/></button>
          </header>
          {mode === 'pin' && <>
            <p>Choose how long this message stays at the top.</p>
            <div className="woi-pin-options" role="radiogroup" aria-label="Pin duration">
              {[['24h','24 hours'], ['7d','7 days'], ['always','Always']].map(([value,label]) =>
                <label key={value} className={pinDuration === value ? 'is-selected' : ''}>
                  <input type="radio" name={'pin-'+item.id} value={value} checked={pinDuration === value}
                    disabled={busy} onChange={() => setPinDuration(value)}/>
                  <span>{label}</span>
                </label>
              )}
            </div>
            <p>You can unpin at any time.</p>
          </>}
          <div className="woi-dialog-buttons">
            <button type="button" className="woi-action-option" disabled={busy} onClick={() => close(true)}>Cancel</button>
            <button type="button" className="woi-action-option woi-action-primary" disabled={busy || !available}
              onClick={() => perform(() => mode === 'pin' ? pinState.setPin(item.id, pinDuration) : pinState.unpin(item.id))}>
              {mode === 'pin' ? 'Pin' : 'Unpin'}
            </button>
          </div>
        </>
      )}

      {mode === 'delete' && (
        <>
          <div className="woi-action-gem woi-delete-icon"><ActionIcon name="delete" /></div>
          <h3>Delete message?</h3>
          <p>Are you sure you want to delete this message?</p>
          <div className="woi-delete-choices">
            <button type="button" className="woi-action-option is-danger" disabled={busy}
              onClick={() => run({action:'delete_me'})}>
              <ActionIcon name="delete"/> Delete for me
            </button>
            {canDeleteEveryone && <button type="button" className="woi-action-option is-danger" disabled={busy}
              onClick={() => run({action:'delete_everyone'})}>
              <ActionIcon name="delete"/> Delete for everyone
            </button>}
            <button type="button" className="woi-action-option" disabled={busy}
              onClick={() => close(true)}>Cancel</button>
          </div>
        </>
      )}

      {mode === 'forward' && (
        <>
          <header className="woi-action-header">
            <div className="woi-action-gem"><ActionIcon name="forward"/></div>
            <h3>Forward message</h3>
            <button type="button" className="woi-action-close" disabled={busy}
              aria-label="Cancel forwarding" onClick={() => close(true)}><Icon name="close" size={20}/></button>
          </header>
          <div className="woi-forward-preview">
            <QuoteCard parts={messageParts} userId={userId}/>
            <p>{messageParts.body}</p>
          </div>

          <div className="woi-reaction-search">
            <Icon name="search" size={19}/>
            <input type="search" aria-label="Search friends or groups" placeholder="Search friends or groups..."
              value={recipientQuery} disabled={busy} onChange={e=>setRecipientQuery(e.target.value)}/>
            {recipientQuery && <button type="button" aria-label="Clear search" disabled={busy}
              onClick={()=>setRecipientQuery('')}>×</button>}
          </div>

          <div className="woi-forward-list">
            {visibleTargets.map(t => {
              const key = t.kind + ':' + t.id
              return <button type="button" className="woi-forward-target" key={key}
                disabled={busy} aria-pressed={key === targetKey} onClick={()=>setTargetKey(key)}>
                <span className="woi-forward-avatar">
                  {t.kind === 'group' ? <Icon name="users" size={19}/> : t.label.slice(0, 1).toUpperCase()}
                </span>
                <span className="woi-forward-name"><strong>{t.label}</strong>
                  <small>{t.kind === 'group' ? 'Group' : 'Friend'}</small></span>
                <span className="woi-forward-check" aria-hidden="true">{key === targetKey ? '✓' : ''}</span>
              </button>
            })}
            {!visibleTargets.length && <p>No friends or groups found.</p>}
          </div>

          {target && <p className="woi-forward-selected">Selected: {target.label}</p>}
          <div className="woi-dialog-buttons">
            <button type="button" className="woi-action-option" disabled={busy}
              onClick={()=>close(true)}>Cancel</button>
            <button type="button" className="woi-action-option woi-action-primary" disabled={busy || !target || !available}
              onClick={()=>perform(async()=>{
                if (!await onForward(target,messageParts.body,item)) throw new Error('Unable to forward the message.')
              })}><ActionIcon name="forward"/> Forward</button>
          </div>
        </>
      )}

      {mode === 'photoCopied' && <>
        <p role="status">Photo copied.</p>
        <button type="button" className="woi-action-option" onClick={() => close(true)}>Done</button>
      </>}
      {mode === 'copied' && <><p role="status">Message copied.</p>
        <button type="button" className="woi-action-option" onClick={() => close(true)}>Done</button></>}
      {error && <p className="woi-action-error" role="alert">{error}</p>}
    </section>
  )

  return (
    <div
      data-original-key={available && !item.hidden ? item.id : undefined}
      data-author-key={item.senderId}
      data-swipe={swipeOK ? 'yes' : undefined}
      onPointerDown={startSwipe}
      onPointerMove={moveSwipe}
      onPointerUp={endSwipe}
      onPointerCancel={endSwipe}
      onLostPointerCapture={endSwipe}
      onDragStart={e => { if (swipe.current) e.preventDefault() }}
      onClickCapture={e => {
        if (Date.now() < blockTap.current && e.detail) {
          e.preventDefault()
          e.stopPropagation()
        }
      }}
      className={`woi-message-bubble ${own ? 'woi-message-sent' : 'woi-message-received'}${available && (messageParts.quote || item.attachment) ? ' woi-message-has-quote' : ''}${selected ? ' woi-forward-checked' : ''}`}
      onContextMenu={e => { e.preventDefault(); if (!selecting && !pendingRef.current) open() }}
      onClick={e => {
        if (selecting) {
          if (available && !e.target.closest('button') && !window.getSelection()?.toString()) {
            forwardSelection.toggle(item.id)
          }
          return
        }
        if (window.matchMedia('(hover: none)').matches && !e.target.closest('button') && !window.getSelection()?.toString() && !pendingRef.current) open()
      }}>
      {swipeOK && <span className="woiSwipeIcon" aria-hidden="true">
        <ActionIcon name="reply"/>
      </span>}
      {available && <QuoteCard parts={messageParts} userId={userId} jump={!selecting && !mode}/>}
      {available && item.attachment && !item.hidden && (
        
        <MediaViewer
          item={item}
          messages={messages}
          kind={kind}
          disabled={selecting}
        >
          {<ChatAttachment
          key={item.id}
          item={item}
          selecting={selecting}
        />}
        </MediaViewer>
      )}

      <p>{available ? messageParts.body : 'This message was deleted.'}</p>
      <span className="woi-message-time">
        {item.editedAt && available && <small>Edited</small>}
        {children}
        {selecting ? (
          available && <button type="button" className="woi-forward-message-check"
            aria-label={selected ? 'Deselect message' : 'Select message'} aria-pressed={selected}
            onClick={e => { e.stopPropagation(); forwardSelection.toggle(item.id) }}>
            {selected ? '✓' : ''}
          </button>
        ) : (
          <button ref={buttonRef} type="button" className="woi-message-action-arrow"
            aria-label="Message actions" aria-expanded={Boolean(mode)} disabled={busy}
            onClick={() => mode ? close() : open()}><ActionIcon name="arrow"/></button>
        )}
      </span>
      {available && !selecting && (

        <button

          ref={face}

          type="button"

          className="rxFace"

          aria-label="React to message"

          aria-expanded={mode === 'quick'}

          disabled={busy}

          onClick={e => {

            e.stopPropagation()

            if (mode === 'quick') {

              close()

            } else {

              open('quick')

            }

          }}

        >

          <ActionIcon name="react"/>

        </button>

      )}

      {available && counts.size > 0 && (
        <div className="rxBadge">
          {[...counts].map(([emoji, count]) => <button type="button" key={emoji}
            aria-label={`React ${emoji}, ${count} reactions`} aria-pressed={emoji === myReaction}
            disabled={busy || selecting} onClick={() => { open(); react(emoji) }}>{emoji}

            {count > 1 && (

              <small>{count}</small>

            )}

          </button>)}
        </div>
      )}
      {mode && !selecting && createPortal(centered ? (
        <div ref={backdropRef} className="woi-action-backdrop" onClick={e => {
          e.stopPropagation()
          if (e.target === e.currentTarget && !pendingRef.current) close(true)
        }}>{content}</div>
      ) : content, document.body)}
    </div>
  )
}


function ChatAttachment({ item, selecting }) {

  const [url, setUrl] = useState('')
  const [status, setStatus] = useState('')
  const [attempt, setAttempt] = useState(0)

  const kind = item.attachment.kind

  const chat = item.groupId == null
    ? 'personal'
    : 'group'

  const ref = useRef(null)

  useEffect(() => {

    const controller = new AbortController()

    let objectUrl

    async function load() {

      setStatus('Loading…')

      try {

        const blob = await messageAttachmentAPI.get(
          chat,
          item.id,
          {
            signal: controller.signal
          }
        )

        if (controller.signal.aborted) return

        objectUrl = URL.createObjectURL(blob)

        setUrl(objectUrl)
        setStatus('')

      } catch {

        if (!controller.signal.aborted) {
          setStatus('Retry')
        }

      }
    }

    if (attempt || !window.IntersectionObserver) {

      load()

    } else {

      const observer = new IntersectionObserver(entries => {

        if (entries.some(entry => entry.isIntersecting)) {

          observer.disconnect()
          load()

        }

      })

      observer.observe(ref.current)

      controller.signal.addEventListener(
        'abort',
        () => observer.disconnect()
      )
    }

    return () => {

      controller.abort()

      if (objectUrl) {
        URL.revokeObjectURL(objectUrl)
      }

    }

  }, [chat, item.id, attempt])

  const style = {
    width: '100%',
    maxHeight: '42vh',
    objectFit: 'contain',
    borderRadius: 12
  }

  return (

    <div
      ref={ref}
      style={{
        gridColumn: '1 / -1',
        width: 'min(54vw, 320px)',
        maxWidth: '100%',
        minHeight: 42
      }}

      onClick={e => {
        if (!selecting) e.stopPropagation()
      }}
    >

      {status === 'Retry' ? (

        <button
          type="button"
          onClick={() => setAttempt(n => n + 1)}
        >
          Retry download
        </button>

      ) : !url ? (

        <span>{status || item.mediaLabel}</span>

      ) : kind === 'image' ? (

        <img
          src={url}
          style={style}
          alt="Shared photo"
        />

      ) : kind === 'audio' ? (

        <audio
          src={url}
          controls
          style={style}
        />

      ) : (

        <video
          src={url}
          controls
          playsInline
          style={style}
        />

      )}

    </div>

  )
}
