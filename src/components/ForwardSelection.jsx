import { ChatDialog, activeChatEditor } from './ChatInteraction'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import Icon from './Icon'
import { splitReply } from './MessageActions'
import './MessageActions.css'

export function useForwardSelection(conversationId, messages) {
  const [selection, setSelection] = useState(null)


  const current = selection?.conversationId === conversationId ? selection : null
  const selectedIds = current?.ids || []
  const selectedMessages = messages.filter(item =>
    !item.deletedAt && !item.hidden && selectedIds.includes(item.id)
  )

  function start(id) {
    setSelection({ conversationId, ids: [id], recipients: false })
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

function ForwardRecipientsDialog({ selection, targets = [], onForward, anchorRef }) {
  const [query, setQuery] = useState('')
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
  const chosen = targets.filter(target => keys.includes(keyOf(target)))
  const visible = targets.filter(target =>
    (target.label + ' ' + (target.kind === 'group' ? 'group' : 'friend'))
      .toLowerCase().includes(query.trim().toLowerCase())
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
    const jobs = failed || chosen.flatMap(target => selection.selectedMessages.map(item => ({
      target,
      text: splitReply(item.text).body,
      messageId: item.id, source: item,
    })))
    if (!jobs.length) return

    sendingRef.current = true
    setBusy(true)

    const unsuccessful = []
    let confirmed = sent

    try {
      for (const job of jobs) {
        try {
          if (!await onForward(job.target, job.text, job.source)) {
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
      else selection.cancel()
    } finally {
      sendingRef.current = false
      setBusy(false)
    }
  }

  return createPortal(
    <ChatDialog dialogRef={backdropRef} className="woi-action-backdrop woi-forward-native-dialog"
      aria-label="Forward messages" onCancel={e => { e.preventDefault(); if (!sendingRef.current) closeRef.current?.() }}
      onClick={e => {
      if (e.target === e.currentTarget && !sendingRef.current && !failed) selection.back()
    }}>
      <section ref={dialogRef} tabIndex={-1}
        className="woi-message-action-menu woi-centered-action woi-multi-forward"
        aria-label="Forward to friends and groups">
        <header className="woi-action-header">
          <div className="woi-action-gem"><Icon name="send" size={20}/></div>
          <h3>Forward to</h3>
          <button type="button" className="woi-action-close" disabled={busy}
            onClick={failed ? selection.cancel : selection.back} aria-label="Close forward"><Icon name="close" size={20}/></button>
        </header>

        <p className="woi-batch-summary">
          {selection.selectedMessages.length} selected · {chosen.length} {chosen.length === 1 ? 'recipient' : 'recipients'}
        </p>

        <div className="woi-reaction-search">
          <Icon name="search" size={19}/>
          <input type="search" placeholder="Search friends or groups..." aria-label="Search friends or groups"
            value={query} disabled={busy || Boolean(failed)} onChange={e=>setQuery(e.target.value)}/>
        </div>

        <div className="woi-forward-list">
          {visible.map(target => {
            const key = keyOf(target)
            const checked = keys.includes(key)
            return <button type="button" className="woi-forward-target" key={key}
              aria-pressed={checked} disabled={busy || Boolean(failed)} onClick={()=>toggleRecipient(key)}>
              <span className="woi-forward-avatar">
                {target.kind === 'group' ? <Icon name="users" size={19}/> : target.label.slice(0,1).toUpperCase()}
              </span>
              <span className="woi-forward-name">
                <strong>{target.label}</strong>
                <small>{target.kind === 'group' ? 'Group' : 'Friend'}</small>
              </span>
              <span className="woi-forward-check" aria-hidden="true">{checked ? '✓' : ''}</span>
            </button>
          })}
          {!visible.length && <p>{query.trim() ? 'No matching friends or groups.' : 'No approved friends or groups available.'}</p>}
        </div>

        {busy && <p role="status">Forwarding… {sent} confirmed</p>}
        {failed && !busy && <div className="woi-action-error" role="alert">
          {sent} sent. {failed.length} not confirmed.
          Retrying an unconfirmed request could send a duplicate.
        </div>}

        <div className="woi-dialog-buttons woi-forward-footer">
          <button type="button" className="woi-action-option" disabled={busy}
            onClick={failed ? selection.cancel : selection.back}>{failed ? 'Close' : 'Back'}</button>
          <button type="button" className="woi-action-option woi-action-primary"
            disabled={busy || !onForward || (!failed && (!chosen.length || !selection.selectedMessages.length))}
            onClick={send}>{busy ? 'Sending…' : failed ? 'Retry' : 'Forward'}</button>
        </div>
      </section>
    </ChatDialog>,
    document.body
  )
}

export function ForwardSelectionBar({ selection, targets = [], onForward }) {
  const anchorRef = useRef(null)
  if (!selection.active) return null
  return <>
    <div ref={anchorRef} className="woi-forward-selection-bar">
      <div className="woi-forward-selection-count">
        <strong>{selection.selectedMessages.length} selected</strong>
        <small>Tap messages to select</small>
      </div>
      <button type="button" className="woi-batch-cancel" onClick={selection.cancel}>Cancel</button>
      <button type="button" className="woi-batch-next" disabled={!selection.selectedMessages.length}
        onClick={e => { e.preventDefault(); e.stopPropagation(); selection.openRecipients() }}><Icon name="send" size={18}/> Forward</button>
    </div>
    {selection.recipients && <ForwardRecipientsDialog selection={selection} targets={targets}
      onForward={onForward} anchorRef={anchorRef}/>}
  </>
}
