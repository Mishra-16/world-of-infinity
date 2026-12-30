import { useEffect, useId, useMemo, useRef, useState } from 'react'
import Icon from './Icon'
import catalog from '../assets/emoji-catalog.json'
import './EmojiPicker.css'

const categoryIcons = {
  'Smileys & Emotion': '😀',
  'People & Body': '👋',
  'Animals & Nature': '🐶',
  'Food & Drink': '🍎',
  'Travel & Places': '🚗',
  Activities: '⚽',
  Objects: '💡',
  Symbols: '❤️',
  Flags: '🏳️',
}

const groups = Object.entries(catalog.groups)

const allEmojis = groups.flatMap(([, emojis]) => emojis)

export default function EmojiPicker({ disabled, onPick }) {
  const [open, setOpen] = useState(false)
  const [category, setCategory] = useState(groups[0][0])
  const [query, setQuery] = useState('')
  const [error, setError] = useState('')

  const rootRef = useRef(null)
  const toggleRef = useRef(null)
  const categoriesRef = useRef(null)
  const gridRef = useRef(null)
  const searchRef = useRef(null)

  const panelId = useId()

  const emojis = useMemo(() => {
    const term = query.trim().toLowerCase()

    if (term) {
      return allEmojis.filter(([emoji, name]) =>
        name.toLowerCase().includes(term) ||
        emoji.includes(term)
      )
    }

    return catalog.groups[category] || []
  }, [category, query])

  useEffect(() => {
    if (!open) return

    function outsideClick(event) {
      if (!rootRef.current?.contains(event.target)) {
        setOpen(false)
      }
    }

    function escape(event) {
      if (event.key === 'Escape') {
        setOpen(false)

        toggleRef.current?.focus({
          preventScroll: true
        })
      }
    }

    document.addEventListener('pointerdown', outsideClick)
    document.addEventListener('keydown', escape)

    return () => {
      document.removeEventListener('pointerdown', outsideClick)
      document.removeEventListener('keydown', escape)
    }
  }, [open])

  useEffect(() => {
    if (gridRef.current) {
      gridRef.current.scrollTop = 0
    }
  }, [category, query, open])

  useEffect(() => {
    const row = categoriesRef.current

    if (!open || disabled || !row) return

    function scrollCategories(event) {
      if (
        Math.abs(event.deltaY) > Math.abs(event.deltaX) &&
        row.scrollWidth > row.clientWidth
      ) {
        event.preventDefault()
        row.scrollLeft += event.deltaY
      }
    }

    row.addEventListener('wheel', scrollCategories, {
      passive: false
    })

    return () => {
      row.removeEventListener('wheel', scrollCategories)
    }
  }, [open, disabled])

  return (
    <div className="woi-emoji-control" ref={rootRef}>

      <button
        type="button"
        className="woi-send-button woi-emoji-toggle"
        ref={toggleRef}
        aria-label="Choose emoji"
        aria-expanded={open && !disabled}
        aria-controls={open && !disabled ? panelId : undefined}
        disabled={disabled}
        onClick={() => {
          setError('')
          setOpen(previous => !previous)
        }}
      >
        <svg
          width="26"
          height="26"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.7"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <circle cx="12" cy="12" r="9" />
          <path d="M8 14.5a4.5 4.5 0 0 0 8 0" />
          <circle cx="9" cy="9" r=".7" fill="currentColor" />
          <circle cx="15" cy="9" r=".7" fill="currentColor" />
        </svg>
      </button>

      {open && !disabled && (
        <section
          id={panelId}
          className="woi-emoji-panel"
          aria-label="Emoji picker"
        >

          {/* Emoji search */}

          <div className="woi-chat-search woi-emoji-search">

            <Icon name="search" size={20} />

            <input
              ref={searchRef}
              type="search"
              aria-label="Search emojis"
              placeholder="Search emojis..."
              value={query}
              onChange={e => {
                setQuery(e.target.value)
                setError('')
              }}
              onKeyDown={e => {
                if (e.key === 'Enter') {
                  e.preventDefault()
                }
              }}
            />

            {query && (
              <button
                type="button"
                className="woi-search-clear"
                aria-label="Clear emoji search"
                onClick={() => {
                  setQuery('')

                  searchRef.current?.focus({
                    preventScroll: true
                  })
                }}
              >
                <Icon name="close" size={16} />
              </button>
            )}

          </div>

          {/* Horizontally scrollable emoji categories */}

          <div
            className="woi-emoji-categories"
            ref={categoriesRef}
            role="group"
            aria-label="Emoji categories"
          >
            {groups.map(([name]) => (
              <button
                type="button"
                key={name}
                title={name}
                aria-label={name}
                aria-pressed={!query.trim() && category === name}
                onClick={() => {
                  setCategory(name)
                  setQuery('')
                  setError('')
                }}
              >
                {categoryIcons[name]}
              </button>
            ))}
          </div>

          {/* Vertically scrollable emoji grid */}

          <div className="woi-emoji-grid" ref={gridRef}>

            {emojis.map(([emoji, name]) => (
              <button
                type="button"
                key={emoji}
                aria-label={name}
                title={name}
                onClick={event => {
                  if (onPick(emoji, event.timeStamp)) {
                    setOpen(false)
                    setQuery('')
                    setError('')
                  } else {
                    setError('Message character limit reached.')
                  }
                }}
              >
                <span>{emoji}</span>
              </button>
            ))}

          </div>

          {!emojis.length && <p>No emojis found.</p>}

          {error && <p role="status">{error}</p>}

        </section>
      )}

    </div>
  )
}