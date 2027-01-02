import LensField from './LensField'
import VoiceNote from './VoiceNote'
import { useChatMedia } from './useChatMedia'
import { activeChatEditor } from './ChatInteraction'
import './MediaLayout.css'
import { copyChatPhoto } from './chatClipboard'
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { createPortal, flushSync } from 'react-dom'
import Icon from './Icon'
import { keepComposerFocus } from './useChatViewport'
import catalog from '../assets/emoji-catalog.json'
import './MessageActions.css'
import './ConversationStyle.css'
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
      <LensField className="woi-reaction-search" onClear={() => setQuery('')}>
        <input type="search" aria-label="Search reactions" placeholder="Search emojis..." value={query}
          onChange={e => setQuery(e.target.value)} />
      </LensField>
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
            disabled={disabled} onClick={() => onPick(emoji)}><span>{emoji}</span></button>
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
    forward: <path d="M2 19q0-9 9-9h3m-5-5 5 5-5 5m7-10 5 5-5 5"/>,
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


function QuoteCard({ parts, userId, messages, jump = false, onVisit }) {
  const [notice, setNotice] = useState('')
  const timer = useRef(null)
  useEffect(() => () => clearTimeout(timer.current), [])
  function visit(event) {
    event.stopPropagation()
    clearTimeout(timer.current)
    if (onVisit?.(parts.originalId, parts.senderId, event.currentTarget)) {
      setNotice('')
      return
    }
    setNotice(parts.originalId ? 'Original unavailable in this chat' : 'Older reply · no message link')
    timer.current = setTimeout(() => setNotice(''), 2600)
  }

  if (!parts.quote) return null

  // Resolve only visible originals from this conversation, never a URL from quoted text.
  const media = parts.originalId && messages?.find(message =>
    message.attachment && !message.hidden && !message.deletedAt &&
    String(message.id) === String(parts.originalId) &&
    String(message.senderId) === String(parts.senderId)
  )
  if (!parts.originalId) {
    jump = false
  }
  return (
    <div className="woi-quote-card" data-media-quote={media ? true : undefined} data-mine={String(parts.senderId) === String(userId)}
      role={jump ? 'button' : undefined}
      tabIndex={jump ? 0 : undefined}
      aria-label={jump ? 'Go to original message: ' + parts.quote : undefined}
      onClick={jump ? visit : undefined}
      onKeyDown={jump ? event => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault()
          visit(event)
        }
      } : undefined}>
      {media && <ReplyMedia key={media.id} item={media} />}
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
    quote, prefix, media: active?.media, mine: active?.mine, sender: active?.label || '',
    originalId: active?.originalId, senderId: active?.senderId,
    select: (item, userId) => setReply({
      media: item.attachment && !item.hidden ? item : null,
      conversationId, originalId: item.id, mine: String(item.senderId) === String(userId),
      senderId: item.senderId,
      sender: String(item.sender || 'Message').slice(0, 150),
      label: String(item.senderId) === String(userId) ? 'You' : item.sender || 'Message',
      text: (splitReply(item.text).body || item.mediaLabel || '').replace(/\s+/g, ' ').trim().slice(0, 180),
    }),
    clear: () => setReply(null),
  }
}

export function ReplyMedia({ item }) {
  const { url } = useChatMedia(item.groupId == null ? 'personal' : 'group', item, { eager: true })
  return <span className="replyMedia" aria-hidden="true">
    {item.attachment.kind === 'audio' ? (
      <svg width="30" height="24" viewBox="0 0 30 24" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
        <path d="M3 10v4 M7 6v12 M11 3v18 M15 8v8 M19 5v14 M23 7v10 M27 10v4" />
      </svg>
    ) : item.attachment.kind === 'video' ? (
      <>{url && <video muted playsInline preload="metadata" src={url + '#t=0.1'} />}<b>▶</b></>
    ) : url ? <img src={url} alt="" /> : '▧'}
  </span>
}

export function ReplyPreview({ reply, onVisit }) {
  const [missing, setMissing] = useState(false)
  const previewTouch = useRef(null)
  useEffect(() => { setMissing(false) }, [reply.originalId])
  if (!reply.quote) return null

  function visit() {
    setMissing(!onVisit(reply.originalId, reply.senderId))
  }

  return (
    <div className="woi-reply-preview woi-reply-composer-card" data-mine={reply.mine}>
      {reply.media && <ReplyMedia key={reply.originalId} item={reply.media} />}
      <div role="button" tabIndex={0} className="woi-visit-original"
        aria-label={`Go to original message from ${reply.sender}: ${reply.quote}`}
        onPointerDown={keepComposerFocus}
        onMouseDown={keepComposerFocus}
        onTouchStart={event => {
          const point = event.touches[0]
          previewTouch.current = event.touches.length === 1
            ? { id: point.identifier, x: point.clientX, y: point.clientY } : null
        }}
        onTouchCancel={() => { previewTouch.current = null }}
        onTouchEnd={event => {
          const start = previewTouch.current
          previewTouch.current = null
          const point = event.changedTouches[0]
          if (!event.cancelable || !start || point?.identifier !== start.id) return
          event.preventDefault()
          if (Math.hypot(point.clientX - start.x, point.clientY - start.y) < 12) visit()
        }}
        onClick={visit}
        onKeyDown={event => {
          if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault()
            visit()
          }
        }}>
        <strong>{reply.sender}</strong>
        <p>{reply.quote}</p>
        {missing && <small role="status">Original message unavailable in this chat</small>}
      </div>
      <button
        type="button"
        onPointerDown={keepComposerFocus}
        onMouseDown={keepComposerFocus}
        onClick={reply.clear}
        aria-label="Cancel reply"
      >
        <Icon name="close" size={20}/>
      </button>
    </div>
  )
}

export default function MessageActions({
  messages = [],
  kind,
  item, userId, onAction, onReply, onVisit, forwardTargets = [], onForward, forwardSelection, pinState, children,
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
  const badge = useRef(null)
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
    if (next !== 'menu') setLifted(false)
    setNow(Date.now())
    setError('')
    setMode(next)
  }

  function close(restore = false) {
    setLifted(false)
    setMode('')
    if (restore && !activeChatEditor()) buttonRef.current?.focus({ preventScroll: true })
  }

  useEffect(() => {
    if (!mode) return
    const timer = setInterval(() => setNow(Date.now()), 1000)
    function outside(e) {
      if (pendingRef.current || centered) return
      if (e.target.closest?.('.woiHoldShade')) {
        if (e.target.closest('button,input,textarea,select,.woi-action-list,.woi-quick-reactions')) return
        e.preventDefault()
        e.stopPropagation()
        close()
        return
      }
      if (!badge.current?.contains(e.target) && !face.current?.contains(e.target) && !panelRef.current?.contains(e.target) && !buttonRef.current?.contains(e.target)) {
        setLifted(false)
        setMode('')
      }
    }
    function keyboard(e) {
      if (e.key === 'Escape' && !pendingRef.current) {
        setLifted(false)
        setMode('')
        if (!activeChatEditor()) buttonRef.current?.focus({ preventScroll: true })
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
    document.addEventListener('pointerdown', outside, true)
    document.addEventListener('keydown', keyboard)
    return () => {
      clearInterval(timer)
      document.removeEventListener('pointerdown', outside, true)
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
      if (panel?.hasAttribute('data-lift')) {
        const view = window.visualViewport
        const rect = buttonRef.current?.closest('.woi-message-bubble')?.getBoundingClientRect()
        const preview = panel.querySelector('.woiHeldMessage')
        if (!rect || !preview) return
        const x = view?.offsetLeft || 0, y = view?.offsetTop || 0
        const width = view?.width || window.innerWidth
        const height = view?.height || window.innerHeight
        panel.style.width = Math.min(310, width - 20) + 'px'
        panel.style.maxHeight = (height - 16) + 'px'
        panel.style.setProperty('--held-max', Math.max(38, Math.min(160, height * .28)) + 'px')
        const left = own ? rect.right - panel.offsetWidth : rect.left
        const top = rect.top - preview.offsetTop
        panel.style.left = Math.max(x + 8, Math.min(left, x + width - panel.offsetWidth - 8)) + 'px'
        panel.style.top = Math.max(y + 8, Math.min(top, y + height - panel.offsetHeight - 8)) + 'px'
        return
      }
      const anchor = (
        mode === 'quick' || mode === 'picker'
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

  useLayoutEffect(() => {
    if (!mode) return
    const field = activeChatEditor()
    if (!field) panelRef.current?.focus({ preventScroll: true })
    else if (mode === 'edit') panelRef.current?.querySelector('textarea')?.focus({ preventScroll: true })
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


  const press = useRef(null)
  const [lifted, setLifted] = useState(false)
  const [heldPhoto, setHeldPhoto] = useState('')
  const liftedMenu = lifted && mode === 'menu' && available && !selecting
  useLayoutEffect(() => {
    if (!liftedMenu) return
    const bubble = buttonRef.current?.closest('.woi-message-bubble')
    const panel = panelRef.current
    function guard(event) {
      const inside = node => node && (bubble?.contains(node) || panel?.contains(node))
      if (event.type === 'selectstart') {
        if (inside(event.target)) event.preventDefault()
        return
      }
      const selection = window.getSelection()
      if (selection && !selection.isCollapsed && inside(selection.anchorNode)) selection.removeAllRanges()
    }
    guard({type:'selectionchange'})
    document.addEventListener('selectstart',guard,true)
    document.addEventListener('selectionchange',guard)
    return () => {
      document.removeEventListener('selectstart',guard,true)
      document.removeEventListener('selectionchange',guard)
    }
  }, [liftedMenu])

  function cancelPress() {
    clearTimeout(press.current?.timer)
    press.current = null
  }

  useEffect(() => cancelPress, [item.id, selecting, busy, mode])

  function startPress(e) {
    cancelPress()
    if (!e.isPrimary || e.button !== 0 || !e.currentTarget.contains(e.target)) return
    startSwipe(e)
    if (e.pointerType === 'mouse' || mode || busy || selecting || !available ||
        e.target.closest('button,a,input,textarea,select,audio,video,[contenteditable]')) return
    const node = e.currentTarget
    const state = { x: e.clientX, y: e.clientY, id: e.pointerId }
    press.current = state
    state.timer = setTimeout(() => {
      if (press.current !== state || !node.isConnected) return
      press.current = null
      swipe.current = null
      blockTap.current = Date.now() + 1200
      setHeldPhoto(node.querySelector('.mvThumb img')?.src || '')
      setLifted(true)
      open()
    }, 420)
  }

  const swipe = useRef(null)
  const blockTap = useRef(0)
  const swipeOK = available && onReply && !mode && !busy && !selecting

  function startSwipe(e) {
    if (!e.isPrimary || e.button !== 0 || !e.currentTarget.contains(e.target)) return
    blockTap.current = 0
    // Keep native playback, seek controls and other actions independent of reply.
    if (e.target.matches('video') && e.clientY >= e.target.getBoundingClientRect().bottom - 42) return
    if (!swipeOK || e.target.closest(
      'button,a,input,textarea,select,audio,dialog,[role="button"]:not(.woi-quote-card):not(img),[contenteditable]'
    )) return
    if (window.getSelection()?.toString() && e.currentTarget.contains(window.getSelection()?.anchorNode)) return
    swipe.current = {
      id: e.pointerId, x: e.clientX, y: e.clientY,
      active: false, message: item.id,
      threshold: e.pointerType === 'touch' ? 24 : 54,
      touch: e.pointerType === 'touch'
    }
  }

  function moveSwipe(e) {
    const hold = press.current
    if (hold && (hold.id !== e.pointerId || Math.hypot(e.clientX - hold.x, e.clientY - hold.y) > 8)) cancelPress()
    const s = swipe.current
    if (!s || s.id !== e.pointerId) return
    const dx = e.clientX - s.x
    const dy = Math.abs(e.clientY - s.y)
    const el = e.currentTarget
    if (!s.active) {
      if (Math.max(Math.abs(dx), dy) < (s.touch ? 6 : 9)) return
      if (s.touch && dx >= 0 && dy < 14 && dx < dy) return
      if (dx <= 0 || dx < (s.touch ? 1 : 1.4) * dy || !swipeOK) {
        swipe.current = null
        return
      }
      cancelPress()
      s.active = true
      if (!el.hasPointerCapture(s.id)) el.setPointerCapture(s.id)
      el.classList.add('woiDragging')
    }
    el.style.setProperty('--pull', Math.max(0, Math.min(dx, 72)) + 'px')
    el.classList.toggle('woiReady', dx >= s.threshold)
  }

  function endSwipe(e) {
    cancelPress()
    const s = swipe.current
    if (!s || s.id !== e.pointerId) return
    swipe.current = null
    const dx = e.clientX - s.x
    const dy = Math.abs(e.clientY - s.y)
    // Fast flicks can end before the first pointermove reaches React.
    if (!s.active && !(e.type === 'pointerup' &&
        dx >= s.threshold && dx > dy)) return
    const el = e.currentTarget
    el.classList.remove('woiDragging', 'woiReady')
    el.style.removeProperty('--pull')
    blockTap.current = Date.now() + 400
    if (swipeOK && s.message === item.id && e.type === 'pointerup'
        && dx >= s.threshold && (!s.touch || dx > dy)) reply()
  }

  function reply() {
    const chatWindow = buttonRef.current?.closest('.woi-chat-window')
    // Commit the preview before Safari measures the focused input.
    flushSync(() => {
      onReply(item, userId)
      close()
    })
    chatWindow?.querySelector('.woi-message-textarea')?.focus({ preventScroll: true })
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
    <section ref={panelRef} tabIndex={-1} data-walnut-menu=""
      data-lift={liftedMenu ? (own ? 'sent' : 'received') : undefined}
      className={'woi-message-action-menu woi-action-' + mode + (centered ? ' woi-centered-action' : '')}
      role="dialog" aria-modal={centered ? true : undefined}
      aria-label={mode === 'delete' ? 'Confirm deletion' : mode === 'forward' ? 'Forward message' : mode === 'edit' ? 'Edit message' : mode === 'pin' ? 'Pin message' : mode === 'unpin' ? 'Unpin message' : 'Message actions'}
      onClick={e => e.stopPropagation()} onContextMenu={e => { e.preventDefault(); e.stopPropagation() }}>
      {mode === 'quick' && available && (
        <>
          {available && <div className="woi-quick-reactions">
          {quick.map(emoji => <button type="button" key={emoji} aria-pressed={emoji === myReaction}
            aria-label={'React ' + emoji} disabled={busy} onClick={() => react(emoji)}><span>{emoji}</span></button>)}
          <button type="button" aria-label="More reactions" disabled={busy} onClick={() => open('picker')}>
            <svg width="17" height="17" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M10 3v14M3 10h14"/></svg>
          </button>
        </div>}
        </>
      )}

      {mode === 'menu' && <>
        {available && <div className="woi-quick-reactions">
          {quick.map(emoji => <button type="button" key={emoji} aria-pressed={emoji === myReaction}
            aria-label={'React ' + emoji} disabled={busy} onClick={() => react(emoji)}><span>{emoji}</span></button>)}
          <button type="button" aria-label="More reactions" disabled={busy} onClick={() => open('picker')}>
            <svg width="17" height="17" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="M10 3v14M3 10h14"/></svg>
          </button>
        </div>}
        {liftedMenu && <div className="woiHeldMessage">
          {messageParts.quote && <small>{messageParts.quote}</small>}
          {item.attachment?.kind === 'image' && heldPhoto
            ? <img alt="Selected photo" src={heldPhoto}/>
            : item.attachment && <strong>{item.mediaLabel}</strong>}
          {messageParts.body}
          <span className="heldTime">{children}</span>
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
          <button data-dismiss="" type="button" disabled={busy} onClick={() => open()} aria-label="Back to actions">×</button>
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
              <QuoteCard messages={messages} parts={messageParts} userId={userId}/>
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
          <div className="pinHeading">
            <h3>{mode === 'pin' ? 'Choose how long your pin lasts' : 'Unpin message?'}</h3>
            <button type="button" disabled={busy} aria-label="Close"
              onClick={() => close(true)}><Icon name="close" size={18}/></button>
          </div>
          {mode === 'pin' && <>
            <p>You can unpin at any time.</p>
            <div className="woi-pin-options" role="radiogroup" aria-label="Pin duration">
              {[['24h','24 hours'], ['7d','7 days'], ['always','Always']].map(([value,label]) =>
                <label key={value} className={pinDuration === value ? 'is-selected' : ''}
                  onClick={event => {
                    if (!activeChatEditor() || busy || event.target.tagName === 'INPUT') return
                    event.preventDefault()
                    setPinDuration(value)
                  }}>
                  <input type="radio" name={'pin-'+item.id} value={value} checked={pinDuration === value}
                    disabled={busy} onChange={() => setPinDuration(value)}/>
                  <span>{label}</span>
                </label>
              )}
            </div>
          </>}
          <div className="woi-dialog-buttons">
            <button data-dismiss="" type="button" className="woi-action-option" disabled={busy} onClick={() => close(true)}>Cancel</button>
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
            <button data-dismiss="" type="button" className="woi-action-option" disabled={busy}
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
            <QuoteCard messages={messages} parts={messageParts} userId={userId}/>
            <p>{messageParts.body}</p>
          </div>

          <LensField className="woi-reaction-search" onClear={() => setRecipientQuery('')}>
            <input type="search" aria-label="Search friends or groups" placeholder="Search friends or groups..."
              value={recipientQuery} disabled={busy} onChange={e=>setRecipientQuery(e.target.value)}/>
          </LensField>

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
            <button data-dismiss="" type="button" className="woi-action-option" disabled={busy}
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
      data-attachment={item.attachment?.kind}
      data-author-key={item.senderId}
      data-swipe={swipeOK ? 'yes' : undefined}
      onPointerDown={startPress}
      onPointerMove={moveSwipe}
      onPointerUp={endSwipe}
      onPointerCancel={endSwipe}
      data-lifted={liftedMenu || undefined}
      data-tools={mode ? 'open' : undefined}
      onLostPointerCapture={e => {
        // A child loses implicit touch capture when the bubble takes over.
        if (e.target === e.currentTarget) endSwipe(e)
      }}
      onDragStart={e => { if (swipe.current) e.preventDefault() }}
      onClickCapture={e => {
        if (Date.now() < blockTap.current && e.currentTarget.contains(e.target) && (e.detail || !e.isTrusted)) {
          e.preventDefault()
          e.stopPropagation()
        }
      }}
      className={`woi-message-bubble ${own ? 'woi-message-sent' : 'woi-message-received'}${available && (messageParts.quote || item.attachment) ? ' woi-message-has-quote' : ''}${selected ? ' woi-forward-checked' : ''}`}
      onContextMenu={e => {
        if (!e.currentTarget.contains(e.target)) return
        e.preventDefault()
        if (mode || selecting || pendingRef.current) return
        const touch = Boolean(press.current) || e.nativeEvent.pointerType === 'touch'
        cancelPress()
        swipe.current = null
        setHeldPhoto(e.currentTarget.querySelector('.mvThumb img')?.src || '')
        setLifted(touch)
        open()
      }}
      onClick={e => {
        if (!e.currentTarget.contains(e.target)) return
        if (selecting) {
          if (available && !e.target.closest('button') && !window.getSelection()?.toString()) {
            forwardSelection.toggle(item.id)
          }
          return
        }
      }}>
      <span className="woiBubbleTail" aria-hidden="true"/>
      {swipeOK && <span className="woiSwipeIcon" aria-hidden="true">
        <ActionIcon name="reply"/>
      </span>}
      {available && item.forwarded && <small className="forwardTag"><ActionIcon name="forward"/> Forwarded</small>}
      {available && <QuoteCard messages={messages} parts={messageParts} userId={userId} jump={!selecting && !mode} onVisit={onVisit}/>}
      {available && item.attachment && !item.hidden && (
        
        <MediaViewer
          userId={userId}
          actions={{
            Reply: reply,
            React: () => open('picker'),
            More: () => open('menu'),
            Pin: () => {
              setPinDuration('7d')
              open(pinState?.pin?.message_id === item.id ? 'unpin' : 'pin')
            },
            Forward: () => {
              if (forwardSelection) return forwardSelection.start(item.id)
              setTargetKey('')
              setRecipientQuery('')
              open('forward')
            },
          }}
          item={item}
          messages={messages}
          kind={kind}
          disabled={selecting}
        >
          {<ChatAttachment
          recent={messages.slice(-6).some(message => message.id === item.id)}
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
        <div ref={badge} className="rxBadge" role="group" aria-label="Message reactions" aria-live="polite">
          {[...counts].map(([emoji, count]) => <button type="button" key={emoji}
            aria-label={`Choose reaction, ${emoji} ${count}`} aria-pressed={emoji === myReaction}
            aria-haspopup="dialog" aria-expanded={mode === 'picker'}
            disabled={busy || selecting} onClick={event => {
              event.stopPropagation()
              if (mode === 'picker') close()
              else open('picker')
            }}>
            <span>{emoji}</span><small>{count}</small>
          </button>)}
        </div>
      )}
      {mode && !selecting && createPortal(centered ? (
        <div ref={backdropRef} className="woi-action-backdrop" onClick={e => {
          e.stopPropagation()
          if (e.target === e.currentTarget && !pendingRef.current) close(true)
        }}>{content}</div>
      ) : liftedMenu ? (
        <div className="woiHoldShade woi-action-backdrop" onClick={e => {
          e.stopPropagation()
          if (e.target === e.currentTarget && !pendingRef.current) close()
        }}>{content}</div>
      ) : content, document.body)}
    </div>
  )
}


function ChatAttachment({ item, selecting, recent }) {

  const [attempt, setAttempt] = useState(0)
  const kind = item.attachment.kind
  const chat = item.groupId == null ? 'personal' : 'group'
  const ref = useRef(null)
  const [eager] = useState(recent)
  const { url, error } = useChatMedia(chat, item, {
    eager, viewportRef: ref, attempt,
  })

  function fitMedia(event) {
    const media = event.currentTarget
    const width = media.videoWidth || media.naturalWidth
    const height = media.videoHeight || media.naturalHeight
    if (!height || !width || media.closest('.photoTiles')) return
    const bubble = media.closest('.woi-message-bubble')
    bubble?.style.setProperty('--media-ratio', String(width / height))
  }

  const style = {
    width: '100%',
    maxHeight: '42vh',
    objectFit: 'contain',
    borderRadius: 12
  }

  return (

    <div
      ref={ref}
      data-preview-kind={kind}
      className={kind === 'video' && url && !selecting ? 'swipeVideo' : undefined}
      style={{
        gridColumn: '1 / -1',
        width: 'min(54vw, 320px)',
        maxWidth: '100%',
        minHeight: kind === 'audio' ? 54 : 42,
        aspectRatio: kind !== 'audio' && !url && !error ? '16 / 9' : undefined,
        display: 'grid',
        alignItems: 'center',
        lineHeight: 1.3
      }}

      onClick={e => {
        if (!selecting) e.stopPropagation()
        if (!selecting && kind === 'video' && e.target === e.currentTarget) {
          const video = e.currentTarget.querySelector('video')
          if (video?.paused) video.play().catch(() => {})
          else video?.pause()
        }
      }}
    >

      {error ? (

        <button
          type="button"
          onClick={() => setAttempt(n => n + 1)}
        >
          Retry download
        </button>

      ) : !url ? (

        <span className="woi-media-placeholder" role="status">
          {item.mediaLabel}
        </span>

      ) : kind === 'image' ? (

        <img
          src={url}
          style={style}
          onLoad={fitMedia}
          decoding="auto"
          fetchPriority={eager ? 'high' : 'auto'}
          role={selecting ? undefined : 'button'}
          tabIndex={selecting ? undefined : 0}
          aria-label={selecting ? undefined : 'Open photo'}
          draggable={false}
          alt="Shared photo"
        />

      ) : kind === 'audio' ? (

        <VoiceNote key={url} url={url} sender={item.sender}/>

      ) : (

        <video
          src={url}
          controls
          playsInline
          onLoadedMetadata={fitMedia}
          preload={eager ? "auto" : "metadata"}
          style={style}
        />

      )}

    </div>

  )
}
