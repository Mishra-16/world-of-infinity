const items = [
  'button:not(:disabled,.woi-emoji-toggle,.woiJump,.woi-auth-submit,.woi-auth-switch button,.woi-welcome-button,.rxFace,.rxBadge button)', 'a[href]', '[role="tab"]', '.woi-input-wrap',
  '.woi-chat-search', '.woi-friends-search', '.find-people-search', '.woi-reaction-search',
  '.woi-group-search', '.woi-friends-card.is-friend', '.woi-friends-user-info strong', '.woi-group-row', '.woi-person-result',
  '.woi-group-member', '.woi-g-glass', '.moreEmoji input', '.woi-profile-field', '.woi-chat-composer .woi-message-textarea',
].join(',')
const send = '.woi-send-button[type=submit],.gemGo,.lensFoot [aria-label="Send"]'

// Pointer capture on touch screens keeps event.target on the first item.
export function bindOptics() {
  const abort = new AbortController()
  const listen = (type, fn) => document.addEventListener(type, fn, { capture:true, passive:true, signal:abort.signal })
  let over
  const reset = () => { over?.removeAttribute('data-loupe'); over = null }
  function track(e) {
    if (!e.isPrimary) return
    const target = e.pointerType === 'mouse' ? e.target : document.elementFromPoint(e.clientX,e.clientY)
    const next = target?.closest(items)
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

  // A separate copy survives when the composer changes back to a mic.
  function fly(button) {
    const icon = button?.querySelector('svg')
    if (!icon || button.disabled || matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const {left,top,width,height} = icon.getBoundingClientRect()
    const plane = icon.cloneNode(true)
    plane.setAttribute('aria-hidden','true')
    Object.assign(plane.style,{position:'fixed',left:left+'px',top:top+'px',width:width+'px',height:height+'px',
      pointerEvents:'none',zIndex:'2147483646',color:'#fff4d5',filter:'drop-shadow(0 0 4px #ffc68c)'})
    const host = button.closest('dialog[open]') || document.body
    host.append(plane)
    if (host !== document.body) {
      const rect = plane.getBoundingClientRect()
      plane.style.left = (2*left-rect.left)+'px'
      plane.style.top = (2*top-rect.top)+'px'
    }
    icon.animate([{opacity:0},{opacity:0},{opacity:1}],420)
    plane.animate([{transform:'none'},{transform:'translate(32px,-42px)',opacity:0,offset:.45},
      {transform:'translate(-24px,20px)',opacity:0,offset:.46},{transform:'none',opacity:1}],
      {duration:460,easing:'ease-in-out'}).finished.finally(()=>plane.remove())
  }
  listen('submit',e=>{ if (e.target.matches('.woi-chat-composer')) fly(e.target.querySelector(send)) })
  listen('click',e=>{
    const button = e.target.closest(send)
    if (button && !button.matches('.woi-send-button[type=submit]')) fly(button)
  })
  return () => { reset(); abort.abort() }
}
