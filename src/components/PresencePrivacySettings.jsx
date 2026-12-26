import { useEffect, useState } from 'react'
import Icon from './Icon'
import { authAPI } from '../services/api'

function PresencePrivacySettings() {
  const [showOnlineStatus, setShowOnlineStatus] =
    useState(null)

  const [isLoading, setIsLoading] =
    useState(true)

  const [isSaving, setIsSaving] =
    useState(false)

  const [error, setError] =
    useState('')

  const [success, setSuccess] =
    useState('')

  const [requestVersion, setRequestVersion] =
    useState(0)

  useEffect(() => {
    let cancelled = false

    async function loadPrivacySettings() {
      try {
        const data = await authAPI.getPresencePrivacy()

        if (!cancelled) {
          setShowOnlineStatus(
            data.show_online_status === true
          )
        }
      } catch {
        if (!cancelled) {
          setError('Unable to load privacy settings.')
        }
      } finally {
        if (!cancelled) {
          setIsLoading(false)
        }
      }
    }

    loadPrivacySettings()

    return () => {
      cancelled = true
    }
  }, [requestVersion])

  async function handlePresenceChange(value) {
    if (isSaving || isLoading) return

    setIsSaving(true)
    setError('')
    setSuccess('')

    try {
      const data =
        await authAPI.updatePresencePrivacy(value)

      setShowOnlineStatus(
        data.show_online_status === true
      )

      setSuccess('Privacy settings saved.')
    } catch (requestError) {
      setError(
        requestError?.message ||
        'Unable to update privacy settings.'
      )
    } finally {
      setIsSaving(false)
    }
  }

  function handleRetry() {
    setError('')
    setIsLoading(true)

    setRequestVersion((previous) => previous + 1)
  }

  return (
    <article className="settings-card">

      <div className="settings-card-heading">

        <Icon name="shield" size={24} />

        <h2>Privacy</h2>

      </div>

      {isLoading ? (

        <p role="status">
          Loading privacy settings...
        </p>

      ) : showOnlineStatus !== null ? (

        <>

          <label className="settings-detail">

            <div>

              <strong>Show online status</strong>

              <p
                style={{
                  fontSize: '13px',
                  color: '#a7bdb5',
                  marginTop: '8px',
                }}
              >
                Allow approved friends to see
                whether you are online or offline.
              </p>

            </div>

            <input
              type="checkbox"
              checked={showOnlineStatus}
              disabled={isSaving}
              onChange={(e) =>
                handlePresenceChange(e.target.checked)
              }
              style={{
                width: '20px',
                height: '20px',
                accentColor: '#10b981',
                cursor: 'pointer',
                flexShrink: 0,
              }}
            />

          </label>

          <p
            style={{
              fontSize: '13px',
              marginTop: '12px',
              color: showOnlineStatus
                ? '#6ee7b7'
                : '#a7bdb5',
            }}
          >
            {showOnlineStatus
              ? 'Your online status is visible to approved friends.'
              : 'Your online and offline status is hidden.'}
          </p>

        </>

      ) : (

        <button
          type="button"
          className="text-button"
          onClick={handleRetry}
        >
          Retry
        </button>

      )}

      {isSaving && (
        <p role="status">Saving preferences...</p>
      )}

      {success && (
        <p
          role="status"
          style={{ color: '#6ee7b7' }}
        >
          {success}
        </p>
      )}

      {error && (
        <p
          role="alert"
          style={{ color: '#fca5a5' }}
        >
          {error}
        </p>
      )}

    </article>
  )
}

export default PresencePrivacySettings