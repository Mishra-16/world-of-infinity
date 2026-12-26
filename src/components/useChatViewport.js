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
  const field = event.currentTarget.form?.querySelector(
    '.woi-message-textarea'
  )

  if (field && document.activeElement === field) {
    event.preventDefault()
  }
}


export default function useChatViewport(
  conversationId,
  messages,
  userId,
  visible = true
) {

  const historyRef = useRef(null)
  const [awayAfter, setAwayAfter] = useState(null)

  const followLatestRef = useRef(true)
  const lastTop = useRef(0)

  const previousConversationRef = useRef(null)
  const previousLastIdRef = useRef(null)
  const animationRef = useRef(null)

  const lastMessage = messages[messages.length - 1]
  const lastId = lastMessage?.id
  const lastSenderId = lastMessage?.senderId


  // STOP RUNNING ANIMATION

  const stopJump = useCallback(() => {

    if (animationRef.current !== null) {

      cancelAnimationFrame(animationRef.current)
      animationRef.current = null

    }

  }, [])


  // AUTOMATIC SCROLL

  const scrollToBottom = useCallback(() => {

    stopJump()

    followLatestRef.current = true
    setAwayAfter(null)

    const history = historyRef.current

    if (!history?.clientHeight) return

    history.scrollTop = history.scrollHeight
    lastTop.current = history.scrollTop

  }, [stopJump])


  // SMOOTH SCROLL ON ARROW CLICK

  const jumpToLatest = useCallback(() => {

    const history = historyRef.current

    if (!history?.clientHeight) return

    stopJump()

    const start = history.scrollTop

    const distance =
      history.scrollHeight -
      history.clientHeight -
      start

    if (
      distance <= 3 ||
      window.matchMedia(
        '(prefers-reduced-motion: reduce)'
      ).matches
    ) {

      scrollToBottom()
      return

    }

    followLatestRef.current = false

    const startedAt = performance.now()

    const duration = Math.min(
      850,
      Math.max(
        380,
        300 + Math.sqrt(distance) * 12
      )
    )

    function animate(now) {

      const t = Math.min(
        1,
        (now - startedAt) / duration
      )

      const eased = t < 0.5

        ? 4 * t * t * t

        : 1 - Math.pow(-2 * t + 2, 3) / 2

      const bottom = Math.max(
        0,
        history.scrollHeight -
        history.clientHeight
      )

      history.scrollTop =
        start + (bottom - start) * eased

      lastTop.current = history.scrollTop

      if (t < 1) {

        animationRef.current =
          requestAnimationFrame(animate)

      } else {

        animationRef.current = null

        scrollToBottom()

      }

    }

    animationRef.current =
      requestAnimationFrame(animate)

  }, [
    scrollToBottom,
    stopJump,
  ])


  // DETECT MANUAL SCROLLING

  const handleHistoryScroll = useCallback(() => {

    const history = historyRef.current

    if (!history?.clientHeight) return

    const top = history.scrollTop

    const gap =
      history.scrollHeight -
      history.clientHeight -
      top

    if (animationRef.current !== null) {

      lastTop.current = top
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

  }, [])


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

    previousConversationRef.current =
      conversationId

    previousLastIdRef.current = lastId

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
    userId,
    visible,
    scrollToBottom,
    stopJump,
  ])


  // TRACK PHOTOS, VIDEOS AND MESSAGE HEIGHT

  useLayoutEffect(() => {

    const history = historyRef.current

    if (!history || !visible) return

    function syncBottom() {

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
    })


    // ALLOW USER TO INTERRUPT ANIMATION

    function interruptJump() {

      if (animationRef.current !== null) {

        stopJump()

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

    showLatest:
      visible && awayAfter !== null,

    newCount,

  }

}