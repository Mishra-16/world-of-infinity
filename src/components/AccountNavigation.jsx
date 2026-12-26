import { useState } from 'react'
import infinityLogo from '../assets/infinity-logo.png'
import './AccountNavigation.css'

const pages = ['Account', 'Your Profile', 'Settings']

function pictureURL(value) {
  if (typeof value !== 'string' || !value.trim()) return ''
  try {
    const base = new URL(
      import.meta.env.VITE_API_BASE_URL || window.location.origin,
      window.location.origin
    )
    const url = new URL(value, base.origin)
    return ['http:', 'https:'].includes(url.protocol) ? url.href : ''
  } catch {
    return ''
  }
}

export function AccountAvatar({ currentUser, className = '' }) {
  const [failedURL, setFailedURL] = useState('')
  const name = currentUser?.display_name || currentUser?.username || 'User'
  const picture = pictureURL(currentUser?.profile_picture)

  return (
    <span className={`woi-preferences-avatar ${className}`}
      role="img" aria-label={`${name}'s profile picture`}>
      {picture && failedURL !== picture ? (
        <img src={picture} alt="" onError={() => setFailedURL(picture)} />
      ) : (
        name.trim().charAt(0).toUpperCase() || 'U'
      )}
    </span>
  )
}

export default function AccountNavigation({ currentUser, activePage, onNavigate }) {
  return (
    <header className="woi-preferences-nav woi-liquid-card">
      <div className="woi-preferences-brand">
        <img src={infinityLogo} alt="" />
        <strong>World Of Infinity</strong>
      </div>

      <nav className="woi-preferences-tabs" aria-label="Account navigation">
        {pages.map(page => (
          <button
            key={page}
            type="button"
            className={`woi-preferences-tab${activePage === page ? ' is-current woi-liquid-control' : ''}`}
            aria-current={activePage === page ? 'page' : undefined}
            onClick={() => {
              if (page !== activePage) onNavigate(page)
            }}
          >
            {page}
          </button>
        ))}
      </nav>

      <AccountAvatar currentUser={currentUser} className="woi-preferences-avatar-small" />
    </header>
  )
}
