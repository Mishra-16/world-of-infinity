import { pasteChatPhoto } from './chatClipboard'
import { useLayoutEffect, useRef } from 'react'
import EmojiPicker from './EmojiPicker'

function resizeTextarea(field) {
  if (!field || !field.clientWidth) return

  const styles = window.getComputedStyle(field)

  const previousScrollTop = field.scrollTop
  const caretAtEnd = field.selectionEnd === field.value.length

  const minHeight = parseFloat(styles.minHeight) || 50
  const maxHeight = parseFloat(styles.maxHeight) || 160

  const borderHeight =
    parseFloat(styles.borderTopWidth) +
    parseFloat(styles.borderBottomWidth)

  field.style.overflowY = 'hidden'
  field.style.height = '0px'

  const requiredHeight = field.scrollHeight + borderHeight

  field.style.height = `${Math.min(
    maxHeight,
    Math.max(minHeight, requiredHeight)
  )}px`

  // The empty-field marker shares the textarea's offset parent.
  const marker = field.nextElementSibling
  if (!field.value && marker?.classList.contains('composerCaret')) {
    marker.style.left = (field.offsetLeft + field.clientLeft + parseFloat(styles.paddingLeft)) + 'px'
    marker.style.top = (field.offsetTop + field.clientTop + parseFloat(styles.paddingTop)
      + (parseFloat(styles.lineHeight) || parseFloat(styles.fontSize) * 1.2) / 2) + 'px'
  }

  if (requiredHeight > maxHeight) {
    field.style.overflowY = 'auto'

    field.scrollTop = caretAtEnd
      ? field.scrollHeight
      : previousScrollTop
  }
}

function MessageComposerInput({
  value,
  disabled = false,
  onChange,
  ...props
}) {
  const inputRef = useRef(null)
  const pendingCaretRef = useRef(null)

function insertEmoji(emoji, timeStamp) {
  const field = inputRef.current

  if (!field || disabled) return false

  const start = field.selectionStart ?? value.length
  const end = field.selectionEnd ?? start

  const next =
    value.slice(0, start) +
    emoji +
    value.slice(end)

  if (next.length > (props.maxLength ?? 2000)) {
    return false
  }

  const caret = start + emoji.length

  if (next === value) {
    field.focus({ preventScroll: true })
    field.setSelectionRange(caret, caret)
    return true
  }

  pendingCaretRef.current = caret

  onChange?.({
    target: { value: next },
    timeStamp
  })

  return true
}

  useLayoutEffect(() => {
  const field = inputRef.current

  resizeTextarea(field)

  if (field && pendingCaretRef.current !== null) {
    const caret = pendingCaretRef.current

    pendingCaretRef.current = null

    field.focus({ preventScroll: true })
    field.setSelectionRange(caret, caret)
  }
}, [value])

  useLayoutEffect(() => {
    const field = inputRef.current

    if (!field) return

    let lastWidth = field.clientWidth

    function handleResize() {
      const width = field.clientWidth

      if (width !== lastWidth) {
        lastWidth = width
        resizeTextarea(field)
      }
    }

    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', handleResize)

      return () => {
        window.removeEventListener('resize', handleResize)
      }
    }

    const observer = new ResizeObserver(handleResize)

    observer.observe(field)

    return () => observer.disconnect()
  }, [])

  function handleKeyDown(event) {
    if (
      event.key === 'Enter' &&
      !event.shiftKey &&
      !event.nativeEvent.isComposing
    ) {
      event.preventDefault()

      if (!disabled && value.trim()) {
        event.currentTarget.form?.requestSubmit()
      }
    }
  }

  return (
  <>
    <EmojiPicker
      disabled={disabled}
      onPick={insertEmoji}
    />

    <textarea
      {...props}
      placeholder={'\u2002' + props.placeholder}
      onFocus={event => {
        resizeTextarea(event.currentTarget)
        props.onFocus?.(event)
      }}
      ref={inputRef}
      className="woi-message-textarea"
        onPaste={event => {
          if (!disabled) pasteChatPhoto(event)
          if (!event.defaultPrevented) props.onPaste?.(event)
        }}
      value={value}
      aria-busy={disabled}
      onBeforeInput={(event) => {
        if (disabled) event.preventDefault()
      }}
      onChange={(event) => {
        if (!disabled) onChange?.(event)
      }}
      rows={1}
      wrap="soft"
      onKeyDown={handleKeyDown}
    />
    <span className="composerCaret" aria-hidden="true" />
  </>
)
}

export default MessageComposerInput