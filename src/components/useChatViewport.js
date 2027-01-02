import {
  useCallback,
  useLayoutEffect,
  useRef,
  useState,
} from 'react'


export function focusChatComposer(form) {
  form?.querySelector('.woi-message-textarea')?.focus({
    preventScroll: true,
  })
}


export function keepComposerFocus(event) {
  // Reply and jump controls are siblings of the composer form.
  const button = event.currentTarget
  const scope = button.form ?? button.closest('.woi-chat-window')
  const field = scope?.querySelector('.woi-message-textarea')

  if (field && document.activeElement === field) {
    event.preventDefault()
  }
}


export default function useChatViewport(
  conversationId,
  messages,
  userId,
  visible = true,
  replyKey = null
) {

  const historyRef = useRef(null)
  const [awayAfter, setAwayAfter] = useState(null)

  const followLatestRef = useRef(true)
  const lastTop = useRef(0)
  const pinUntil = useRef(0)

  const previousConversationRef = useRef(null)
  const previousLastIdRef = useRef(null)
  const animationRef = useRef(null)

  const lastMessage = messages[messages.length - 1]
  const lastId = lastMessage?.id
  const lastSenderId = lastMessage?.senderId


  // STOP RUNNING ANIMATION

  const stopJump = useCallback(() => {

    if (animationRef.current !== null) {

      const { frame, element } = animationRef.current
      cancelAnimationFrame(frame)
      animationRef.current = null
      // Cancel the native animation at its current position on user input.
      element.scrollTo({ top: element.scrollTop, behavior: 'instant' })

    }

  }, [])


  // AUTOMATIC SCROLL

  const scrollToBottom = useCallback(() => {

    stopJump()

    followLatestRef.current = true
    setAwayAfter(null)

    const history = historyRef.current

    if (!history?.clientHeight) return

    history.scrollTo({top:history.scrollHeight, behavior:'instant'})
    lastTop.current = history.scrollTop

  }, [stopJump])


  // Let the browser take over momentum scrolling. Only observe progress
  // from JS, so WebKit and React never drive scrollTop on the same frame.
  const jumpToLatest = useCallback(() => {
    const history = historyRef.current
    if (!history?.clientHeight) return
    if (animationRef.current?.original) stopJump()
    if (animationRef.current) return

    const bottom = () => Math.max(0, history.scrollHeight - history.clientHeight)
    const start = Math.max(0, Math.min(history.scrollTop, bottom()))
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    followLatestRef.current = false
    pinUntil.current = 0
    history.scrollTo({ top: start, behavior: 'instant' })

    const jump = { element: history, frame: null }
    animationRef.current = jump
    let previous = start
    let stillSince = performance.now()
    let attempts = 0
    let settledFrames = 0

    function finish() {
      animationRef.current = null
      // Ignore late momentum events until the next intentional gesture.
      pinUntil.current = performance.now() + 350
      scrollToBottom()
    }

    function watch(now) {
      if (animationRef.current !== jump) return
      if (historyRef.current !== history || !history.clientHeight) {
        stopJump()
        return
      }

      const top = history.scrollTop
      const target = bottom()
      settledFrames = Math.abs(target - top) <= 1 ? settledFrames + 1 : 0
      if (settledFrames >= 2) {
        finish()
        return
      }

      if (top !== previous) stillSince = now
      previous = top
      // The keyboard, images or incoming messages can change the destination.
      // Retarget only after the browser stops, then enforce the exact bottom.
      if (now - stillSince >= 200 && !settledFrames) {
        if (attempts >= 2 || Math.abs(target - top) <= 3) {
          finish()
          return
        }
        glide(now)
        return
      }
      jump.frame = requestAnimationFrame(watch)
    }

    function glide(now) {
      attempts += 1
      stillSince = now
      history.scrollTo({ top: bottom(), behavior: 'smooth' })
      jump.frame = requestAnimationFrame(watch)
    }

    if (reduced || bottom() - start <= 1) {
      finish()
      return
    }
    // Separate the momentum stop and smooth scroll into distinct frames.
    jump.frame = requestAnimationFrame(glide)
  }, [scrollToBottom, stopJump])


  // Jump within this chat only. Never scroll the page or focus the row.
  const visitOriginal = useCallback((id, senderId, card) => {
    const history = historyRef.current
    if (!history?.clientHeight || id == null || senderId == null) return false
    const target = Array.from(history.querySelectorAll('[data-original-key]')).find(row =>
      row.dataset.originalKey === String(id) && row.dataset.authorKey === String(senderId)
    )
    if (!target) return false
    if (card) {
      const source = card.closest('.woi-message-bubble')
      if (!source || !history.contains(source) ||
          !(target.compareDocumentPosition(source) & Node.DOCUMENT_POSITION_FOLLOWING)) return false
    }

    stopJump()
    pinUntil.current = 0
    followLatestRef.current = false
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const destination = () => {
      const rect = target.getBoundingClientRect()
      const delta = rect.top - history.getBoundingClientRect().top
      const space = history.clientHeight - rect.height
      return Math.max(0, Math.min(history.scrollHeight - history.clientHeight,
        history.scrollTop + delta - Math.max(0, space / 2)))
    }
    const job = { element: history, frame: null, original: true }
    animationRef.current = job
    let previous = history.scrollTop
    let still = performance.now()
    let retries = 0
    function finish() {
      animationRef.current = null
      lastTop.current = history.scrollTop
      const atEnd = history.scrollHeight - history.clientHeight - history.scrollTop <= 3
      followLatestRef.current = atEnd
      setAwayAfter(atEnd ? null : previousLastIdRef.current ?? 0)
      const marker = String(performance.now())
      target.dataset.replyTarget = marker
      setTimeout(() => {
        if (target.dataset.replyTarget === marker) delete target.dataset.replyTarget
      }, 2000)
    }
    function watch(now) {
      if (animationRef.current !== job) return
      if (!history.contains(target) || historyRef.current !== history) {
        stopJump()
        return
      }
      const top = history.scrollTop
      const goal = destination()
      if (Math.abs(top - goal) <= 1) {
        finish()
        return
      }
      if (top !== previous) still = now
      previous = top
      if (now - still > 220) {
        if (retries++) {
          history.scrollTo({ top: goal, behavior: 'instant' })
          finish()
          return
        }
        history.scrollTo({ top: goal, behavior: 'smooth' })
        still = now
      }
      job.frame = requestAnimationFrame(watch)
    }
    history.scrollTo({ top: destination(), behavior: reduced ? 'instant' : 'smooth' })
    if (reduced) finish()
    else job.frame = requestAnimationFrame(watch)
    return true
  }, [stopJump])

  // Touch release can arrive even when WebKit suppresses click during inertia.
  // A subsequent click is harmless because jumpToLatest ignores active jumps.
  const handleJumpRelease = useCallback(event => {
    if (!event.isPrimary || event.pointerType !== 'touch') return
    const rect = event.currentTarget.getBoundingClientRect()
    if (event.clientX < rect.left || event.clientX > rect.right ||
        event.clientY < rect.top || event.clientY > rect.bottom) return
    jumpToLatest()
  }, [jumpToLatest])

  // A preview changes the available history height before the keyboard settles.
  // Keep the previous bottom anchor only if the reader was following latest.
  const preserveLatest = useCallback(() => {
    if (!followLatestRef.current || animationRef.current !== null) return
    pinUntil.current = performance.now() + 700
    scrollToBottom()
  }, [scrollToBottom])

  useLayoutEffect(() => {
    if (visible && replyKey) preserveLatest()
    else pinUntil.current = 0
  }, [replyKey, visible, conversationId, preserveLatest])

  // DETECT MANUAL SCROLLING

  const handleHistoryScroll = useCallback(() => {

    const history = historyRef.current

    if (!history?.clientHeight) return

    const top = Math.max(0, Math.min(history.scrollTop, history.scrollHeight - history.clientHeight))

    const gap =
      history.scrollHeight -
      history.clientHeight -
      top

    if (animationRef.current !== null) {

      lastTop.current = top
      return

    }

    // Safari may deliver a delayed scroll after clamping the resized list.
    if (gap > 3 && followLatestRef.current && performance.now() < pinUntil.current) {
      scrollToBottom()
      return
    }

    if (gap <= 3) {

      followLatestRef.current = true

      setAwayAfter(null)

    } else if (
      top < lastTop.current &&
      followLatestRef.current
    ) {

      followLatestRef.current = false

      setAwayAfter(
        previousLastIdRef.current ?? 0
      )

    }

    lastTop.current = top

  }, [scrollToBottom])


  // TRACK CONVERSATION AND NEW MESSAGES

  useLayoutEffect(() => {

    const previousId =
      previousLastIdRef.current

    const conversationChanged =
      previousConversationRef.current !==
      conversationId

    const ownNewMessage =
      lastId != null &&
      Number(lastId) > Number(previousId ?? 0) &&
      String(lastSenderId) === String(userId)

    // Mobile scroll events may arrive after a message or a resize callback.
    // Observe any upward movement before replacing the unread boundary.
    if (!conversationChanged && !ownNewMessage && followLatestRef.current) {
      handleHistoryScroll()
    }

    if (visible && !conversationChanged && previousId != null &&
        Number(lastId) > Number(previousId) && (followLatestRef.current || ownNewMessage) &&
        !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      const row = historyRef.current?.querySelector(`[data-original-key="${Number(lastId)}"]`)
      row?.animate?.([{ opacity: 0.6, translate: '0 4px' }, { opacity: 1, translate: '0 0' }],
        { duration: 160, easing: 'ease-out' })
    }

    previousConversationRef.current =
      conversationId

    previousLastIdRef.current = lastId

    if (conversationChanged && visible && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      historyRef.current?.animate?.([{opacity:0.7}, {opacity:1}], {duration:140, easing:'ease-out'})
    }

    if (conversationChanged || ownNewMessage) {

      stopJump()

      followLatestRef.current = true

      setAwayAfter(null)

    }

    if (visible && followLatestRef.current) {

      scrollToBottom()

    }

  }, [
    conversationId,
    messages.length,
    lastId,
    lastSenderId,
    lastMessage?.reactions?.length,
    handleHistoryScroll,
    userId,
    visible,
    scrollToBottom,
    stopJump,
  ])


  // TRACK PHOTOS, VIDEOS AND MESSAGE HEIGHT

  useLayoutEffect(() => {

    const history = historyRef.current

    if (!history || !visible) return

    function focusComposer(event) {
      if (event.target.matches('.woi-message-textarea')) {
        if (event.type !== 'focusout' && !followLatestRef.current) scrollToBottom()
        preserveLatest()
      }
    }
    const panel = history.closest('.woi-chat-window')
    panel?.addEventListener('input', focusComposer)
    panel?.addEventListener('focusin', focusComposer)
    panel?.addEventListener('focusout', focusComposer)
    const viewport = window.visualViewport
    function settleKeyboard() {
      if (performance.now() < pinUntil.current) syncBottom()
    }
    viewport?.addEventListener('resize', settleKeyboard)
    viewport?.addEventListener('scroll', settleKeyboard)

    function syncBottom() {
      if (followLatestRef.current && history.scrollTop < lastTop.current - 3) {
        handleHistoryScroll()
      }

      if (
        followLatestRef.current &&
        animationRef.current === null
      ) {

        scrollToBottom()

      }

    }

    syncBottom()

    const sizes =
      typeof ResizeObserver !== 'undefined'

        ? new ResizeObserver(syncBottom)

        : null

    sizes?.observe(history)

    function observeRow(row) {

      if (row.nodeType === 1) {

        sizes?.observe(row)

      }

    }

    Array.from(history.children).forEach(
      observeRow
    )

    const changes = new MutationObserver(records => {

      for (const record of records) {
        if (record.target !== history) continue

        record.removedNodes.forEach(node => {

          if (node.nodeType === 1) {

            sizes?.unobserve(node)

          }

        })

        record.addedNodes.forEach(observeRow)

      }

      syncBottom()

    })

    changes.observe(history, {
      childList: true,
      subtree: true,
    })


    // ALLOW USER TO INTERRUPT ANIMATION

    function interruptJump() {
      pinUntil.current = 0

      if (animationRef.current !== null) {

        const visiting = animationRef.current.original
        stopJump()
        if (visiting) setAwayAfter(previousLastIdRef.current ?? 0)
        handleHistoryScroll()

      }

    }

    const inputs = [
      'wheel',
      'touchstart',
      'pointerdown',
      'keydown',
    ]

    inputs.forEach(type => {

      history.addEventListener(
        type,
        interruptJump
      )

    })

    history.addEventListener(
      'load',
      syncBottom,
      true
    )

    history.addEventListener(
      'loadedmetadata',
      syncBottom,
      true
    )

    window.addEventListener(
      'resize',
      syncBottom
    )


    return () => {

      stopJump()

      panel?.removeEventListener('input', focusComposer)
      panel?.removeEventListener('focusin', focusComposer)
      panel?.removeEventListener('focusout', focusComposer)
      viewport?.removeEventListener('resize', settleKeyboard)
      viewport?.removeEventListener('scroll', settleKeyboard)
      changes.disconnect()

      sizes?.disconnect()

      inputs.forEach(type => {

        history.removeEventListener(
          type,
          interruptJump
        )

      })

      history.removeEventListener(
        'load',
        syncBottom,
        true
      )

      history.removeEventListener(
        'loadedmetadata',
        syncBottom,
        true
      )

      window.removeEventListener(
        'resize',
        syncBottom
      )

    }

  }, [
    conversationId,
    visible,
    scrollToBottom,
    stopJump,
    handleHistoryScroll,
    preserveLatest,
  ])


  // COUNT DISTINCT NEW INCOMING MESSAGES

  const newCount = awayAfter === null

    ? 0

    : new Set(

        messages.filter(message =>

          Number(message.id) >
            Number(awayAfter) &&

          String(message.senderId) !==
            String(userId) &&

          !message.hidden &&

          !message.deletedAt

        ).map(message => String(message.id))

      ).size


  return {

    historyRef,

    handleHistoryScroll,

    scrollToBottom,

    jumpToLatest,
    handleJumpRelease,
    visitOriginal,

    showLatest:
      visible && awayAfter !== null,

    newCount,

  }

}