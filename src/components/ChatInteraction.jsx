import { useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'

const editor = '.woi-message-textarea, .woi-message-action-menu :is(textarea,input[type="search"]), .woi-emoji-search input, .lensCard :is(textarea,input[type="text"])'
const actions = [
  '.woi-message-bubble', '.woi-message-action-menu', '.woi-action-backdrop',
  '.woi-forward-selection-bar', '.woi-pinned-bar', '.woiClearTrigger',
  '.woiClearDialog', '.woi-emoji-control', '.woi-keyboard-overlay',
  '.mvGlass', '.gemTools', '.gemVoice', '.lensCard',
].join(',')

export function activeChatEditor() {
  const field = document.activeElement
  return field?.matches(editor) ? field : null
}

// React capture also covers action menus portalled to document.body.
export function useChatInteractions() {
  const tap = useRef(null)
  const returnField = useRef(null)

  function preserve(e) {
    const field = activeChatEditor()
    if (!field || !e.target.closest(actions)) return
    if (e.target.matches(editor) && field.matches('.woi-message-textarea')) {
      returnField.current = field
    }
    if (e.target.closest('input:not([type="radio"]),textarea,select,video,audio,[contenteditable]')) return
    if (e.button === 0) e.preventDefault()
  }

  function remember(e) {
    if (!e.target.matches(editor)) return
    if (e.target.matches('.woi-message-textarea')) {
      returnField.current = null
      return
    }
    if (e.relatedTarget?.matches?.('.woi-message-textarea')) returnField.current = e.relatedTarget
    else if (e.relatedTarget && !e.relatedTarget.matches?.(editor)) returnField.current = null
  }

  function restore(e) {
    const field = returnField.current
    const active = activeChatEditor()
    if (!field?.isConnected || !active || active === field) return
    if (!e.target.closest('button,.woi-action-backdrop,.woi-keyboard-overlay') ||
        e.target.closest('input,textarea,.woi-emoji-categories,.woi-emoji-search')) return
    field.focus({ preventScroll: true })
  }

  function begin(e) {
    tap.current = null
    if (e.touches.length !== 1) return
    const node = e.target.closest('button,.woi-quote-card[role="button"],.woi-message-bubble')
    if (!node || !node.closest(actions) ||
        e.target.closest('input,textarea,video,audio,a,.mvThumb,.mvGlass,dialog .lensStage')) return
    if (node.closest('.gemTools,.gemVoice,.lensCard,.mvGlass') ||
        (node.matches('.woi-message-bubble') && window.getSelection()?.toString())) return
    const t = e.touches[0]
    tap.current = { node, id: t.identifier, x: t.clientX, y: t.clientY, time: e.timeStamp }
  }

  function release(e) {
    const start = tap.current
    tap.current = null
    const t = e.changedTouches[0]
    if (!start || !e.cancelable || e.defaultPrevented || e.touches.length ||
        t?.identifier !== start.id || e.timeStamp - start.time > 500 ||
        Math.hypot(t.clientX - start.x, t.clientY - start.y) > 10) return
    const node = start.node
    if (!node.isConnected || !node.contains(document.elementFromPoint(t.clientX, t.clientY))) return
    // One activation per tap. Leave drag, selection, and native inputs alone.
    e.preventDefault()
    node.click()
  }

  return {
    onPointerDownCapture: preserve, onMouseDownCapture: preserve,
    onFocusCapture: remember, onClickCapture: restore,
    onTouchStartCapture: begin, onTouchEndCapture: release,
    onTouchCancelCapture: () => { tap.current = null },
  }
}

// A native modal makes the composer inert. Keep native dialogs when the
// keyboard is closed, and use a viewport-sized overlay while typing.
export function ChatDialog({ dialogRef, children, onCancel, ...props }) {
  const [typing] = useState(() => Boolean(activeChatEditor()))
  const overlay = useRef(null)
  const cancel = useRef(onCancel)
  useLayoutEffect(() => { cancel.current = onCancel }, [onCancel])
  useLayoutEffect(() => {
    const dialog = dialogRef.current
    if (!typing) {
      if (!dialog.open) dialog.showModal()
      return () => { if (dialog.open) dialog.close() }
    }
    const viewport = window.visualViewport
    function size() {
      if (!viewport || !overlay.current) return
      Object.assign(overlay.current.style, {
        top: viewport.offsetTop + 'px', left: viewport.offsetLeft + 'px',
        height: viewport.height + 'px', width: viewport.width + 'px',
      })
    }
    function key(e) {
      if (e.key === 'Escape' && !dialog.classList.contains('woi-forward-native-dialog')) cancel.current?.(e)
      if (e.key !== 'Tab' || dialog.classList.contains('woi-forward-native-dialog')) return
      const items = Array.from(dialog.querySelectorAll('button:enabled,input:enabled,textarea:enabled,a[href]'))
      const index = items.indexOf(document.activeElement)
      if (index < 0 || (e.shiftKey ? index === 0 : index === items.length - 1)) {
        e.preventDefault()
        items[e.shiftKey ? items.length - 1 : 0]?.focus({ preventScroll: true })
      }
    }
    size()
    viewport?.addEventListener('resize', size)
    viewport?.addEventListener('scroll', size)
    document.addEventListener('keydown', key)
    return () => {
      viewport?.removeEventListener('resize', size)
      viewport?.removeEventListener('scroll', size)
      document.removeEventListener('keydown', key)
    }
  }, [typing, dialogRef])
  const dialog = <dialog {...props} ref={dialogRef} open={typing || undefined}
    onCancel={onCancel}>{children}</dialog>
  if (!typing) return dialog
  return createPortal(
    <div className="woi-keyboard-overlay" ref={overlay}
      onClick={event => {
        event.stopPropagation()
        if (event.target === event.currentTarget) onCancel?.(event)
      }}>
      {dialog}
    </div>, document.body
  )
}
