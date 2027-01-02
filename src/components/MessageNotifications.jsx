import { useLayoutEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import Icon from './Icon'

import {
  getMessagePreferences,
  saveMessagePreferences,
  unlockMessageSound,
  playMessageSound,
} from '../services/messageNotifications'

export function MessageNotificationSettings({ userId }) {
  const [preferences, setPreferences] = useState(
    () => getMessagePreferences(userId)
  )

  const [error, setError] = useState('')

  async function testSound() {
    void unlockMessageSound()
    const ok = await playMessageSound()
    setError(ok ? '' : 'Allow sound for this site, then tap Test sound again.')
  }

  function updatePreference(field, value) {
    const updated = {
      ...preferences,
      [field]: value,
    }

    if (!saveMessagePreferences(userId, updated)) {
      setError('Unable to save notification preferences.')
      return
    }

    setPreferences(updated)
    setError('')

    if (field === 'soundEnabled' && value) {
      void testSound()
    }
  }

  return (
    <article className="settings-card">

      <div className="settings-card-heading">

        <Icon name="bell" size={24} />

        <h2>Notifications</h2>

      </div>

      <label className="settings-detail">

        <span>Message notifications</span>

        <input
          type="checkbox"
          checked={preferences.notificationsEnabled}
          onChange={(e) =>
            updatePreference(
              'notificationsEnabled',
              e.target.checked
            )
          }
          style={{
            width: '20px',
            height: '20px',
            accentColor: '#10b981',
            cursor: 'pointer',
          }}
        />

      </label>

      <label className="settings-detail">

        <span>Notification sounds</span>

        <input
          type="checkbox"
          checked={preferences.soundEnabled}
          onChange={(e) =>
            updatePreference(
              'soundEnabled',
              e.target.checked
            )
          }
          style={{
            width: '20px',
            height: '20px',
            accentColor: '#10b981',
            cursor: 'pointer',
          }}
        />

      </label>

      <button className="crystalSound" type="button" onClick={testSound}>Test sound</button>
      {error && (
        <p role="alert" style={{ color: '#fca5a5' }}>
          {error}
        </p>
      )}

    </article>
  )
}

export function MessageNotificationHost({ userId, hidePopup = false }) {
  const [notice, setNotice] = useState(null)
  const [blocked, setBlocked] = useState(false)

  useLayoutEffect(() => {
    let live = true
    let timer
    if (hidePopup) queueMicrotask(() => { if (live) setNotice(null) })

    function unlockAudio() {
      if (getMessagePreferences(userId).soundEnabled) {
        void unlockMessageSound()
      }
    }

    function handleNotification(event) {
      const data = event.detail

      if (hidePopup || data?.userId !== userId) return

      const preferences =
        getMessagePreferences(userId)

      if (!hidePopup && preferences.notificationsEnabled) {
        setNotice(data)

        clearTimeout(timer)

        timer = setTimeout(() => {
          setNotice(null)
        }, 4500)
      }

      if (preferences.soundEnabled) {
        void playMessageSound(() => live).then(ok => { if (live) setBlocked(!ok) })
      }
    }

    window.addEventListener(
      'infinity:message-notification',
      handleNotification
    )

    window.addEventListener('click', unlockAudio, true)
    window.addEventListener('touchend', unlockAudio, { passive: true })
    window.addEventListener(
      'pointerdown',
      unlockAudio
    )

    window.addEventListener(
      'keydown',
      unlockAudio
    )

    return () => {
      live = false
      window.removeEventListener('click', unlockAudio, true)
      clearTimeout(timer)

      window.removeEventListener(
        'infinity:message-notification',
        handleNotification
      )

      window.removeEventListener('touchend', unlockAudio)
      window.removeEventListener(
        'pointerdown',
        unlockAudio
      )

      window.removeEventListener(
        'keydown',
        unlockAudio
      )
    }
  }, [userId, hidePopup])

  if (hidePopup || !notice) return null

  return createPortal(
    <div
      className="crystalNotice" role="status"
      style={{
        position: 'fixed',
        top: '24px',
        right: '24px',
        zIndex: 9999,
        width: 'min(340px, calc(100vw - 48px))',
        boxSizing: 'border-box',
        padding: '18px',
        display: 'flex',
        alignItems: 'center',
        gap: '12px',
        borderRadius: '18px',
        border: '1px solid #59e9b880',
        background: '#09251ff5',
        color: '#ffffff',
        boxShadow: `
          inset 0 1px 5px #caffdf60,
          0 0 22px #00ffb52b
        `,
        backdropFilter: 'blur(18px)',
      }}
    >

      <Icon name="bell" size={23} />

      <div style={{ flex: 1, minWidth: 0 }}>
        <strong>{notice.title}</strong>

        <p
          style={{
            margin: '6px 0 0',
            overflowWrap: 'anywhere',
            color: '#b8d7cd',
          }}
        >
          From {notice.sender}
        </p>
        {(blocked || !getMessagePreferences(userId).soundEnabled) && (
          <button type="button" className="crystalSound" onClick={async () => {
            const prefs = getMessagePreferences(userId)
            saveMessagePreferences(userId,{...prefs,soundEnabled:true})
            void unlockMessageSound()
            setBlocked(!await playMessageSound())
          }}>Enable sound</button>
        )}
      </div>

      <button
        type="button"
        aria-label="Dismiss notification"
        onClick={() => setNotice(null)}
        style={{
          background: 'transparent',
          border: 0,
          color: '#ffffff',
          cursor: 'pointer',
        }}
      >
        <Icon name="close" size={18} />
      </button>

    </div>, document.body
  )
}