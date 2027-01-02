import { useEffect, useRef, useState } from 'react'
import { apiRequest } from '../services/api'
import { splitReply } from './MessageActions'
import './MessageActions.css'

function storePin(setCache, endpoint, next) {
  setCache(previous => {
    if (JSON.stringify(previous[endpoint] || null) === JSON.stringify(next)) return previous
    return { ...previous, [endpoint]: next }
  })
}

export function useChatPin(kind, conversationId, cache, setCache) {
  const endpoint = conversationId == null ? null :
    '/messaging/' + (kind === 'group' ? 'groups' : 'personal') + '/' + conversationId + '/pin/'
  // Keep only the current dashboard session's pin snapshots. Revalidate on open.
  const pin = cache[endpoint] || null
  const [error, setError] = useState('')
  const requestVersion = useRef(0)
  const currentEndpoint = useRef(endpoint)
  const changing = useRef(false)

  useEffect(() => {
    currentEndpoint.current = endpoint
    requestVersion.current += 1
    changing.current = false
    let alive = true
    let loading = false
    async function refresh() {
      if (!endpoint || changing.current || loading) return
      loading = true
      const version = requestVersion.current
      try {
        const result = await apiRequest(endpoint)
        if (alive && version === requestVersion.current) {
          storePin(setCache, endpoint, result?.pin || null)
        }
      } catch (e) {
        if (alive && version === requestVersion.current && [401,403,404].includes(e.status)) {
          setCache(previous => previous[endpoint] ? { ...previous, [endpoint]: null } : previous)
        }
      } finally {
        loading = false
      }
    }
    refresh()
    const timer = setInterval(refresh, 4000)
    return () => {
      alive = false
      clearInterval(timer)
    }
  }, [endpoint, setCache])

  async function update(method, body) {
    if (!endpoint || changing.current) throw new Error('Please wait for the current pin action.')
    changing.current = true
    const version = ++requestVersion.current
    setError('')
    try {
      const result = await apiRequest(endpoint, { method, body })
      if (currentEndpoint.current === endpoint && version === requestVersion.current) {
        storePin(setCache, endpoint, result?.pin || null)
      }
    } catch (e) {
      if (currentEndpoint.current === endpoint && version === requestVersion.current) {
        setError(e.message || 'Pin action failed.')
      }
      throw e
    } finally {
      if (version === requestVersion.current) changing.current = false
    }
  }


  return {
    pin, error,
    setPin: (messageId, duration) => update('POST', { message_id: messageId, duration }),
    unpin: messageId => update('DELETE', { message_id: messageId }),
  }
}

export function PinnedMessageBar({ pinState, messages, userId, onVisit }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const pin = pinState.pin
  const [expanded, setExpanded] = useState(false)
  const controls = useRef(null)
  const toggle = useRef(null)
  useEffect(() => {
    if (!expanded) return
    function outside(e) {
      if (!controls.current?.contains(e.target)) setExpanded(false)
    }
    function escape(e) {
      if (e.key === 'Escape') {
        setExpanded(false)
        toggle.current?.focus({preventScroll:true})
      }
    }
    document.addEventListener('pointerdown', outside, true)
    document.addEventListener('keydown', escape)
    return () => {
      document.removeEventListener('pointerdown', outside, true)
      document.removeEventListener('keydown', escape)
    }
  }, [expanded])
  if (!pin) return null
  const local = messages.find(item => item.id === pin.message_id)
  if (local?.deletedAt || local?.hidden) return null
  const parts = splitReply(local?.text || local?.mediaLabel || pin.content)
  const sender = String(pin.sender_id) === String(userId) ? 'You' : pin.sender
  return (
    <div className="woi-pinned-bar">
      <span className="woi-pin-gem" aria-hidden="true"><svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d="m15 3 6 6-4 1-4 4v4l-2 2-3-5-5-3 2-2h4l4-4z"/><path d="m8 16-5 5"/></svg></span>
      <div className="woi-pinned-text">
        <strong aria-label={`Pinned message from ${sender}`}>{sender}</strong>
        <span>{parts.body || local?.mediaLabel || "Attachment"}</span>
        {error && <small role="alert">{error}</small>}
      </div>
      <div className="pinControls" ref={controls}>
        <button type="button" ref={toggle} aria-label="Pinned message options"
          disabled={busy} aria-expanded={expanded} onClick={() => {
            setError('')
            setExpanded(!expanded)
          }}>
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <path d="m5 9 7 7 7-7"/>
          </svg>
        </button>
        {expanded && <div className="pinChoices">
          <button type="button" onClick={async () => {
            setExpanded(false)
            setBusy(true)
            try { await pinState.unpin(pin.message_id) }
            catch (e) { setError(e.message || 'Unable to unpin.') }
            finally { setBusy(false) }
          }}>Unpin</button>
          <button type="button" onClick={() => {
            setExpanded(false)
            if (!onVisit(pin.message_id, pin.sender_id ?? local?.senderId)) {
              setError('This message is unavailable in this chat.')
            }
          }}>Go to message</button>
        </div>}
      </div>
    </div>
  )
}
