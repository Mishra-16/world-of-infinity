// Coordinates are relative to the center of the fitted photo.
export function attachPhotoGestures(stage, image) {
  const pointers = new Map()
  let scale = 1, x = 0, y = 0
  let safariScale = 0
  const cleanup = []
  function listen(name, fn) {
    stage.addEventListener(name, fn, { passive: false })
    cleanup.push(() => stage.removeEventListener(name, fn))
  }
  function local(e) {
    const rect = stage.getBoundingClientRect()
    return { x: e.clientX - rect.left - rect.width / 2, y: e.clientY - rect.top - rect.height / 2 }
  }
  function paint() {
    const w = stage.clientWidth, h = stage.clientHeight
    if (!image.naturalWidth || !image.naturalHeight || !w || !h) return
    const fit = Math.min(w / image.naturalWidth, h / image.naturalHeight)
    const bound = (n, extent) => Math.sign(n) * Math.min(Math.abs(n), Math.max(0, extent / 2))
    x = bound(x, image.naturalWidth * fit * scale - w)
    y = bound(y, image.naturalHeight * fit * scale - h)
    image.style.transform = `translate3d(${x}px,${y}px,0) scale(${scale})`
    stage.style.cursor = scale > 1 ? 'grab' : 'zoom-in'
  }
  function zoom(next, from, to = from) {
    if (!Number.isFinite(next)) return
    next = Math.max(1, Math.min(6, next))
    x = to.x - (from.x - x) * next / scale
    y = to.y - (from.y - y) * next / scale
    scale = next
    if (scale === 1) x = y = 0
    paint()
  }
  function span() {
    const [a, b] = pointers.values()
    if (!b) return { center: a, distance: 1 }
    return {
      center: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
      distance: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)),
    }
  }
  listen('pointerdown', e => {
    if (e.button !== 0 || pointers.size >= 2) return
    stage.setPointerCapture(e.pointerId)
    pointers.set(e.pointerId, local(e))
  })
  listen('pointermove', e => {
    if (!pointers.has(e.pointerId)) return
    const before = span()
    pointers.set(e.pointerId, local(e))
    const after = span()
    zoom(scale * after.distance / before.distance, before.center, after.center)
  })
  for (const name of ['pointerup', 'pointercancel', 'lostpointercapture']) {
    listen(name, e => pointers.delete(e.pointerId))
  }
  // Chromium and Firefox report trackpad pinch as Ctrl+wheel.
  listen('wheel', e => {
    if (!e.ctrlKey && !e.metaKey && scale === 1) return
    e.preventDefault()
    if (safariScale || pointers.size) return
    const point = local(e)
    if (e.ctrlKey || e.metaKey) zoom(scale * Math.exp(-e.deltaY * .01), point)
    else {
      x -= e.deltaX
      y -= e.deltaY
      paint()
    }
  })
  // Safari on macOS emits GestureEvents instead of wheel events.
  listen('gesturestart', e => {
    e.preventDefault()
    if (!pointers.size) safariScale = scale
  })
  listen('gesturechange', e => {
    e.preventDefault()
    if (!safariScale || pointers.size) return
    zoom(safariScale * e.scale, Number.isFinite(e.clientX) && Number.isFinite(e.clientY)
      ? local(e) : { x: 0, y: 0 })
  })
  listen('gestureend', e => { e.preventDefault(); safariScale = 0 })
  listen('dblclick', e => zoom(scale > 1 ? 1 : 2, local(e)))
  listen('keydown', e => {
    if (!['+', '=', '-', '0'].includes(e.key) || e.ctrlKey || e.metaKey) return
    e.preventDefault()
    zoom(e.key === '0' ? 1 : scale * (e.key === '-' ? .8 : 1.25), { x: 0, y: 0 })
  })
  const observer = new ResizeObserver(paint)
  observer.observe(stage)
  return () => {
    observer.disconnect()
    cleanup.forEach(remove => remove())
  }
}
