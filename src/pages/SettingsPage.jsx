import { useState } from 'react'
import Icon from '../components/Icon'
import AccountNavigation from '../components/AccountNavigation'
import './SettingsPage.css'
import PresencePrivacySettings from '../components/PresencePrivacySettings'
import { authAPI } from '../services/api'
import {
  MessageNotificationSettings,
} 
from '../components/MessageNotifications'

const inputStyle = {
  width: '100%',
  boxSizing: 'border-box',
  padding: '14px 18px',
  borderRadius: '14px',
  border: '1px solid #60918466',
  background: '#071511',
  color: '#ffffff',
  font: 'inherit',
}

function SettingsPage({
  currentUser,
  onNavigate,
  userId,
  isAdmin,
  onBack,
  onAdminApprovals,
  onLogout,
}) {
  const [showPasswordForm, setShowPasswordForm] =
    useState(false)

  const [currentPassword, setCurrentPassword] =
    useState('')

  const [newPassword, setNewPassword] =
    useState('')

  const [confirmPassword, setConfirmPassword] =
    useState('')

  const [showPasswords, setShowPasswords] =
    useState(false)

  const [isSaving, setIsSaving] =
    useState(false)

  const [error, setError] =
    useState('')

  function resetPasswordForm() {
    setCurrentPassword('')
    setNewPassword('')
    setConfirmPassword('')
    setShowPasswords(false)
    setError('')
    setShowPasswordForm(false)
  }

  function getErrorMessage(requestError) {
    const data = requestError?.data

    const fields = [
      'current_password',
      'new_password',
      'confirm_password',
      'non_field_errors',
      'detail',
    ]

    for (const field of fields) {
      const value = data?.[field]

      if (Array.isArray(value) && value.length) {
        return value.join(' ')
      }

      if (typeof value === 'string') {
        return value
      }
    }

    return requestError?.message ||
      'Unable to change password. Please try again.'
  }

  async function handleChangePassword(e) {
    e.preventDefault()

    if (isSaving) return

    setError('')

    if (
      !currentPassword ||
      !newPassword ||
      !confirmPassword
    ) {
      setError('Please complete all password fields.')
      return
    }

    if (newPassword.length < 8) {
      setError(
        'Password must contain at least 8 characters.'
      )
      return
    }

    if (newPassword !== confirmPassword) {
      setError('New passwords do not match.')
      return
    }

    if (currentPassword === newPassword) {
      setError(
        'New password must be different from the current password.'
      )
      return
    }

    setIsSaving(true)

    try {
      await authAPI.changePassword({
        current_password: currentPassword,
        new_password: newPassword,
        confirm_password: confirmPassword,
      })
    } catch (requestError) {
      setError(getErrorMessage(requestError))
      setIsSaving(false)
      return
    }

    resetPasswordForm()

    window.alert(
      'Password changed successfully. Please sign in again.'
    )

    await onLogout()
  }

  return (
    <section className="woi-settings-v3">
      <AccountNavigation currentUser={currentUser} activePage="Settings"
        onNavigate={page => { if (!isSaving) onNavigate(page) }} />

      <div className="find-people-page woi-settings-v3-content">

      <div className="find-people-heading">

        <button
          type="button"
          className="text-button glassBack"
          onClick={onBack}
          disabled={isSaving}
        >
          <span className="outsideArrow" aria-hidden="true">←</span>Back
        </button>

        <h1>Settings</h1>

      </div>

      <div className="settings-grid">

        {/* SECURITY SETTINGS */}

        <article className="settings-card woi-settings-security">

          <div className="settings-card-heading">

            <Icon name="shield" size={24} />

            <h2>Account security</h2>

          </div>

          <p>Manage your account password.</p>

          {!showPasswordForm ? (

            <button
              type="button"
              className="text-button woi-settings-action woi-liquid-control"
              onClick={() => setShowPasswordForm(true)}
            >
              Change password
              <Icon name="arrow" size={18} />
            </button>

          ) : (

            <form
              onSubmit={handleChangePassword}
              style={{
                display: 'grid',
                gap: '14px',
                marginTop: '20px',
              }}
            >

              <label htmlFor="current-password">
                Current password
              </label>

              <input
                id="current-password"
                type={showPasswords ? 'text' : 'password'}
                autoComplete="current-password"
                placeholder="Enter current password"
                value={currentPassword}
                maxLength={4096}
                required
                disabled={isSaving}
                style={inputStyle}
                onChange={(e) => {
                  setCurrentPassword(e.target.value)
                  setError('')
                }}
              />

              <label htmlFor="new-password">
                New password
              </label>

              <input
                id="new-password"
                type={showPasswords ? 'text' : 'password'}
                autoComplete="new-password"
                placeholder="Enter new password"
                value={newPassword}
                minLength={8}
                maxLength={128}
                required
                disabled={isSaving}
                style={inputStyle}
                onChange={(e) => {
                  setNewPassword(e.target.value)
                  setError('')
                }}
              />

              <label htmlFor="confirm-password">
                Confirm new password
              </label>

              <input
                id="confirm-password"
                type={showPasswords ? 'text' : 'password'}
                autoComplete="new-password"
                placeholder="Confirm new password"
                value={confirmPassword}
                maxLength={128}
                required
                disabled={isSaving}
                style={inputStyle}
                onChange={(e) => {
                  setConfirmPassword(e.target.value)
                  setError('')
                }}
              />

              <label
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '10px',
                  cursor: 'pointer',
                }}
              >
                <input
                  type="checkbox"
                  checked={showPasswords}
                  onChange={(e) =>
                    setShowPasswords(e.target.checked)
                  }
                  disabled={isSaving}
                />

                Show passwords
              </label>

              <p style={{ fontSize: '13px' }}>
                Use at least 8 characters, including
                uppercase, lowercase, a number and
                a special character.
              </p>

              {error && (
                <p
                  role="alert"
                  style={{
                    color: '#fca5a5',
                    fontSize: '14px',
                  }}
                >
                  {error}
                </p>
              )}

              <div className="admin-request-actions">

                <button
                  type="submit"
                  className="admin-approve-button"
                  disabled={isSaving}
                >
                  {isSaving
                    ? 'Updating password...'
                    : 'Update password'}
                </button>

                <button data-dismiss=""
                  type="button"
                  className="admin-reject-button"
                  disabled={isSaving}
                  onClick={resetPasswordForm}
                >
                  Cancel
                </button>

              </div>

            </form>

          )}

        </article>

        <MessageNotificationSettings userId={userId} />

        <PresencePrivacySettings />

        {/* ADMIN SETTINGS */}

        {isAdmin && (

          <article className="settings-card woi-settings-administration">

            <div className="settings-card-heading">

              <Icon name="users" size={24} />

              <h2>Administration</h2>

            </div>

            <p>Manage incoming friendship approvals.</p>

            <button
              type="button"
              className="text-button woi-settings-action woi-liquid-control"
              onClick={onAdminApprovals}
              disabled={isSaving}
            >
              Admin approvals
              <Icon name="arrow" size={18} />
            </button>

          </article>

        )}

      </div>

      </div>
    </section>
  )
}

export default SettingsPage