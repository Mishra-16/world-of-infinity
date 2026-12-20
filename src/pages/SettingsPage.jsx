import { useState } from 'react'
import Icon from '../components/Icon'

function SettingsPage({
  username,
  isAdmin,
  onLogout,
  profileOnly = false,
  onAdminApprovals,
}) {
  const [showLogoutConfirmation, setShowLogoutConfirmation] =
    useState(false)

  return (
    <section className="find-people-page">

      <div className="find-people-heading">

        <span className="section-label">
          YOUR PREFERENCES
        </span>

        <h1>
          {profileOnly ? 'Your Profile' : 'Settings'}
          <span className="cyan-dot">.</span>
        </h1>

        <p>Manage your account and session.</p>

      </div>

      <div className="settings-grid">

        {/* ACCOUNT INFORMATION */}

        <article className="settings-card">

          <div className="settings-card-heading">

            <Icon name="users" size={24} />

            <h2>Account information</h2>

          </div>

          {isAdmin && (
            <button
              type="button"
              className="text-button"
              onClick={onAdminApprovals}
            >
              Admin approvals
              <Icon name="shield" size={18} />
            </button>
          )}

          <div className="settings-profile">

            <div className="avatar">
              {username.charAt(0).toUpperCase()}
            </div>

            <div>

              <h3>{username}</h3>

              <span>World of Infinity</span>

            </div>

          </div>

          <div className="settings-detail">

            <span>Account identifier</span>

            <strong>{username}</strong>

          </div>

          <div className="settings-detail">

            <span>Account role</span>

            <strong>
              {isAdmin ? 'Administrator' : 'Member'}
            </strong>

          </div>

          <div className="settings-detail">

            <span>Account status</span>

            <strong className="settings-active">
              Active session
            </strong>

          </div>

        </article>

        {/* SESSION MANAGEMENT */}

        <article className="settings-card">

          <div className="settings-card-heading">

            <Icon name="shield" size={24} />

            <h2>Session management</h2>

          </div>

          <p>
            Manage your current session and securely
            exit your account once backend authentication
            is connected.
          </p>

          {!showLogoutConfirmation ? (

            <button
              type="button"
              className="settings-logout-button"
              onClick={() =>
                setShowLogoutConfirmation(true)
              }
            >
              Logout
            </button>

          ) : (

            <div className="logout-confirmation">

              <h3>Confirm logout</h3>

              <p>
                Are you sure you want to log out?
                Temporary session data will be lost.
              </p>

              <div className="admin-request-actions">

                <button
                  type="button"
                  className="admin-reject-button"
                  onClick={onLogout}
                >
                  Yes, logout
                </button>

                <button
                  type="button"
                  className="admin-approve-button"
                  onClick={() =>
                    setShowLogoutConfirmation(false)
                  }
                >
                  Cancel
                </button>

              </div>

            </div>

          )}

        </article>

      </div>

    </section>
  )
}

export default SettingsPage