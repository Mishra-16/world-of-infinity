const items = [
  'button:not(:disabled,.woi-emoji-toggle,.woiJump,.woi-auth-submit,.woi-auth-switch button,.woi-welcome-button,.rxFace,.rxBadge button)', 'a[href]', '[role="tab"]', '.woi-input-wrap',
  '.woi-chat-search', '.woi-friends-search', '.find-people-search', '.woi-reaction-search',
  '.woi-group-search', '.woi-friends-card.is-friend', '.woi-group-row', '.woi-person-result',
  '.woi-group-member', '.woi-g-glass', '.moreEmoji input', '.woi-profile-field', '.woi-chat-composer .woi-message-textarea',
].join(',')

// Pointer capture on touch screens keeps event.target on the first item.
export function bindOptics() {
  const abort = new AbortController()
  const listen = (type, fn) => document.addEventListener(type, fn, { capture:true, passive:true, signal:abort.signal })
  let over
  const reset = () => { over?.removeAttribute('data-loupe'); over = null }
  function track(e) {
    if (!e.isPrimary) return
    const target = e.pointerType === 'mouse' ? e.target : document.elementFromPoint(e.clientX,e.clientY)
    const next = target?.closest(".woiVoiceNote button,.woi-multi-forward .woi-action-close,.woi-forward-target,.woi-forward-footer button,.woi-forward-selection-bar button,.forwardNote .woi-emoji-grid,.forwardNote .woi-emoji-categories,.walnut-action,.neutralCancel,.eraseThought,.woi-password-toggle,.gemMic,.woi-emoji-toggle,button[aria-label='Attach']") ? null : target?.closest(items)
    // Leave navigation state and emoji selection intact. Only one node gets the lens.
    if (over === next) return
    reset()
    over = next
    over?.setAttribute('data-loupe','')
  }
  listen('pointerdown',track)
  // Safari can synthesize mouse hover after touch. Only pointer events own the lens.
  listen('pointerleave',e => { if (e.target === document) reset() })
  listen('pointermove',track)
  listen('pointerup',e => { if (e.pointerType !== 'mouse') reset() })
  window.addEventListener('blur', reset, {signal:abort.signal})
  listen('keydown',reset)
  listen('scroll',reset)
  listen('pointercancel',reset)
  listen('pointerout',e => { if (e.pointerType === 'mouse' && !e.relatedTarget) reset() })
  listen('pointerover',e => { if (e.pointerType === 'mouse') track(e) })

  return () => { reset(); abort.abort() }
}
