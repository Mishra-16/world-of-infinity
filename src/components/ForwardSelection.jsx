import AvatarContent from './AvatarContent'
import EmojiPicker from './EmojiPicker'
import { newAlbum } from './album'
import LensField from './LensField'
import { ChatDialog, activeChatEditor } from './ChatInteraction'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import Icon from './Icon'
import { splitReply, ReplyMedia } from './MessageActions'
import './MessageActions.css'

export function useForwardSelection(conversationId, messages) {
  const [selection, setSelection] = useState(null)


  const current = selection?.conversationId === conversationId ? selection : null
  const selectedIds = current?.ids || []
  const selectedMessages = messages.filter(item =>
    !item.deletedAt && !item.hidden && selectedIds.includes(item.id)
  )

  function start(id) {
    setSelection({ conversationId, ids: Array.isArray(id) ? id : [id], recipients: false })
  }

  function toggle(id) {
    if (!messages.some(item => item.id === id && !item.deletedAt && !item.hidden)) return
    setSelection(previous => {
      if (!previous || previous.conversationId !== conversationId || previous.recipients) return previous
      return {
        ...previous,
        ids: previous.ids.includes(id)
          ? previous.ids.filter(value => value !== id)
          : [...previous.ids, id],
      }
    })
  }

  return {
    active: Boolean(current),
    selectedIds,
    selectedMessages,
    recipients: Boolean(current?.recipients),
    start,
    toggle,
    openRecipients: () => {
      if (selectedMessages.length) {
        setSelection(previous => previous && ({ ...previous, recipients: true }))
      }
    },
    back: () => setSelection(previous => previous && ({ ...previous, recipients: false })),
    cancel: () => setSelection(null),
  }
}

function DoubleArrow() {
  return <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M2 19q0-9 9-9h3m-5-5 5 5-5 5m7-10 5 5-5 5"/>
  </svg>
}

function ForwardRecipientsDialog({ selection, targets = [], onComplete, onForward, anchorRef }) {
  const [hoverKey, setHoverKey] = useState(null)
  function highlight(event) {
    const point = event.touches?.[0] || event
    const row = document.elementFromPoint(point.clientX, point.clientY)?.closest('[data-recipient]')
    setHoverKey(row && event.currentTarget.contains(row) ? row.dataset.recipient : null)
  }
  const [query, setQuery] = useState('')
  const [cutoff] = useState(() => Date.now() - 30 * 86400000)
  const noteField = useRef(null)
  const [note, setNote] = useState('')
  const [keys, setKeys] = useState([])
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(null)
  const [sent, setSent] = useState(0)
  const dialogRef = useRef(null)
  const backdropRef = useRef(null)
  const sendingRef = useRef(false)
  const closeRef = useRef(null)

  useLayoutEffect(() => {
    closeRef.current = failed ? selection.cancel : selection.back
  }, [failed, selection.cancel, selection.back])

  const keyOf = target => target.kind + ':' + target.id
  const media = selection.selectedMessages.filter(item => item.attachment)
  const first = media[0]
  const byKey = new Map(targets.map(target => [keyOf(target), target]))
  const chosen = keys.map(key => byKey.get(key)).filter(Boolean)
  const visible = targets.filter(target =>
    (target.label + ' ' + (target.username || '') + ' ' + (target.kind === 'group' ? 'group' : 'friend'))
      .toLowerCase().includes(query.trim().replace(/^@/, '').toLowerCase())
  )

  useLayoutEffect(() => {
    const panel = dialogRef.current
    const dashboard = anchorRef.current?.closest('.woi-dashboard')
    if (panel && dashboard) {
      const styles = getComputedStyle(dashboard)
      for (const property of ['--search-normal', '--search-hover', '--search-focus']) {
        const value = styles.getPropertyValue(property)
        if (value.trim()) panel.style.setProperty(property, value)
      }
    }
    const viewport = window.visualViewport
    const backdrop = backdropRef.current

    function resize() {
      if (!viewport || !backdrop) return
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
  }, [anchorRef])

  useEffect(() => {
    const previousFocus = document.activeElement
    if (!activeChatEditor()) dialogRef.current?.focus({ preventScroll: true })
    function keydown(event) {
      if (event.key === 'Escape' && !sendingRef.current) {
        event.preventDefault()
        if (dialogRef.current?.querySelector('.woi-emoji-panel')) return
        closeRef.current?.()
      }
      if (event.key !== 'Tab') return
      const controls = Array.from(dialogRef.current?.querySelectorAll(
        'button:not(:disabled), input:not(:disabled)'
      ) || [])
      if (!controls.length) {
        event.preventDefault()
        return
      }
      const first = controls[0]
      const last = controls[controls.length - 1]
      if (event.shiftKey && (document.activeElement === first || !dialogRef.current?.contains(document.activeElement))) {
        event.preventDefault()
        last.focus()
      } else if (!event.shiftKey && (document.activeElement === last || !dialogRef.current?.contains(document.activeElement))) {
        event.preventDefault()
        first.focus()
      }
    }
    document.addEventListener('keydown', keydown)
    return () => {
      document.removeEventListener('keydown', keydown)
      if (previousFocus?.isConnected) previousFocus.focus({ preventScroll: true })
    }
    // Dialog owns focus for its mounted lifetime.
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  function toggleRecipient(key) {
    if (busy || failed) return
    setKeys(previous => previous.includes(key)
      ? previous.filter(value => value !== key)
      : [...previous, key])
  }

  async function send() {
    if (sendingRef.current || !onForward) return
    const jobs = failed || chosen.flatMap(target => {
      let album
      const batch = selection.selectedMessages.map((source,index,items) => {
        if (source.attachment?.kind !== 'image') album = undefined
        else if (!album && items[index+1]?.attachment?.kind === 'image') album = newAlbum()
        return { target, text: splitReply(source.text).body, source, album }
      })
      if (batch.length && note.trim()) batch.push({target, text:note.trim()})
      return batch
    })
    if (!jobs.length) return

    sendingRef.current = true
    setBusy(true)

    const unsuccessful = []
    let confirmed = sent

    try {
      for (const job of jobs) {
        try {
          if (!await onForward(job.target, job.text, job.source, job.album)) {
            unsuccessful.push(job)
          } else {
            confirmed += 1
            setSent(confirmed)
          }
        } catch {
          unsuccessful.push(job)
        }
      }

      if (unsuccessful.length) setFailed(unsuccessful)
      else {
        selection.cancel()
        onComplete?.(jobs.at(-1).target)
      }
    } finally {
      sendingRef.current = false
      setBusy(false)
    }
  }

  return createPortal(
    <ChatDialog dialogRef={backdropRef} className="woi-action-backdrop woi-forward-native-dialog"
      aria-label="Forward messages" onCancel={e => { e.preventDefault(); if (!sendingRef.current) closeRef.current?.() }}
      onClick={e => {
      if (e.target === e.currentTarget && !sendingRef.current && !failed && !dialogRef.current?.querySelector('.woi-emoji-panel')) selection.back()
    }}>
      <section ref={dialogRef} tabIndex={-1}
        className="woi-message-action-menu woi-centered-action woi-multi-forward"
        aria-label="Forward to friends and groups">
        <header className="woi-action-header">
          <button type="button" className="woi-action-close" disabled={busy}
            data-dismiss={failed ? '' : undefined} onClick={failed ? selection.cancel : selection.back} aria-label="Close forward"><Icon name="close" size={20}/></button>
          <h3>Forward {selection.selectedMessages.length > 1 ? 'messages' : 'message'} to</h3>
        </header>

        <p className="woi-batch-summary">
          {selection.selectedMessages.length} selected · {chosen.length} {chosen.length === 1 ? 'recipient' : 'recipients'}
        </p>

        <LensField className="recipientSearch" onClear={() => setQuery('')}>
          <input type="search" placeholder="Search friends or groups..." aria-label="Search recipients"
            value={query} disabled={busy || Boolean(failed)} onChange={e=>setQuery(e.target.value)}/>
        </LensField>

        <div className="woi-forward-list" onPointerMove={highlight} onPointerDown={highlight}
          onPointerLeave={() => setHoverKey(null)} onTouchMove={highlight}
          onTouchEnd={() => setHoverKey(null)} onTouchCancel={() => setHoverKey(null)}>
          {['Recent chats','Other chats'].map((label,index) => {
            const rows = visible.filter(target => (target.recent >= cutoff) === (index === 0))
              .sort((a,b) => b.recent - a.recent || a.label.localeCompare(b.label))

            return <section key={label}>
              <h4>{label}</h4>
              {!rows.length && <small>{index ? 'No other chats' : 'No recent chats'}</small>}
              {rows.map(target => {
            const key = keyOf(target)
            const checked = keys.includes(key)
            return <button type="button" className="woi-forward-target" key={key} data-recipient={key} data-highlight={hoverKey === key}
              aria-pressed={checked} disabled={busy || Boolean(failed)} onClick={()=>toggleRecipient(key)}>
              <span className="woi-forward-avatar">
                {target.avatar ? <AvatarContent user={{avatarUrl:target.avatar,username:target.label}}/> : target.kind === 'group' ? <Icon name="users" size={19}/> : target.label.slice(0,1).toUpperCase()}
              </span>
              <span className="woi-forward-name">
                <strong>{target.label}</strong>
                <small>{target.kind === 'group' ? 'Group' : 'Friend'}</small>
              </span>
              <span className="woi-forward-check" aria-hidden="true">{checked ? '✓' : ''}</span>
            </button>
              })}
            </section>
          })}
          {!visible.length && <p>{query.trim() ? 'No matching friends or groups.' : 'No approved friends or groups available.'}</p>}
        </div>

        {chosen.length > 0 && <div className="forwardExtras">
          <div className="mediaNote">
            {first && <div className="noteThumb" aria-label={first.mediaLabel}>
              {first.attachment.kind === 'audio' ? <><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M3 16v-4a9 9 0 0 1 18 0v4M3 13h4v8H5q-2 0-2-2zm18 0h-4v8h2q2 0 2-2z"/></svg>Audio</> :
                <ReplyMedia key={first.id} item={first}/>}
              {media.length > 1 && <sup>+{media.length-1}</sup>}
            </div>}
          <div className="forwardNote">
            <EmojiPicker persistent disabled={busy || Boolean(failed)} onPick={emoji => {
              const field = noteField.current
              const start = field.selectionStart ?? note.length
              const next = note.slice(0,start) + emoji + note.slice(field.selectionEnd ?? start)
              if (next.length > 2000) return false
              setNote(next)
              requestAnimationFrame(() => {
                field.focus({ preventScroll:true })
                field.setSelectionRange(start + emoji.length,start + emoji.length)
              })
              return true
            }}/>
            <input ref={noteField} value={note} maxLength={2000} disabled={busy || Boolean(failed)}
              placeholder="Add a message" aria-label="Add a message" onChange={e=>setNote(e.target.value)} />
          </div>
          </div>
        </div>}
        {busy && <p role="status">Forwarding… {sent} confirmed</p>}
        {failed && !busy && <div className="woi-action-error" role="alert">
          {sent} sent. {failed.length} not confirmed.
          Retrying an unconfirmed request could send a duplicate.
        </div>}

        <div className="woi-dialog-buttons woi-forward-footer">
          <div className="chosenChats" aria-live="polite" title={chosen.map(t=>t.label).join(', ')}>
            <span>{chosen[0]?.label}</span>{chosen.length > 1 && <strong>+{chosen.length-1}</strong>}
          </div>
          <button type="button" className="woi-action-option woi-action-primary"
            disabled={busy || !onForward || (!failed && (!chosen.length || !selection.selectedMessages.length))}
            onClick={send}><DoubleArrow/>{busy ? 'Sending…' : failed ? 'Retry' : selection.selectedMessages.length > 1 ? 'Forward All' : 'Forward'}</button>
        </div>
      </section>
    </ChatDialog>,
    document.body
  )
}

export function ForwardSelectionBar({ selection, targets = [], onComplete, onForward }) {
  const anchorRef = useRef(null)
  if (!selection.active) return null
  return <>
    <div ref={anchorRef} className="woi-forward-selection-bar">
      <button data-dismiss="" type="button" className="woi-batch-cancel" aria-label="Cancel selection" onClick={selection.cancel}><Icon name="close" size={20}/></button>
      <strong className="woi-forward-selection-count">{selection.selectedMessages.length} selected</strong>
      <button type="button" className="woi-batch-next" disabled={!selection.selectedMessages.length}
        aria-label={selection.selectedMessages.length > 1 ? 'Forward All' : 'Forward'}
        onClick={e => { e.preventDefault(); e.stopPropagation(); selection.openRecipients() }}><DoubleArrow/></button>
    </div>
    {selection.recipients && <ForwardRecipientsDialog selection={selection} targets={targets}
      onComplete={onComplete} onForward={onForward} anchorRef={anchorRef}/>}
  </>
}
