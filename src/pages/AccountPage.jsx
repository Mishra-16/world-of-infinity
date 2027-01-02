import { useRef } from 'react'

import Icon from '../components/Icon'
import AccountNavigation, { AccountAvatar } from '../components/AccountNavigation'

import './AccountPage.css'

function ActionIcon({ name }) {
  if (name === 'settings') return <Icon name="settings" size={34} />
  return (
    <svg width="34" height="34" viewBox="0 0 24 24" fill="none"
      stroke="currentColor" strokeWidth="1.7" strokeLinecap="round"
      strokeLinejoin="round" aria-hidden="true">
      {name === 'profile' ? (
        <><circle cx="12" cy="7" r="4" />
          <path d="M3.5 22v-2a8.5 8.5 0 0 1 17 0v2Z" /></>
      ) : (
        <><path d="M14 7l5 5-5 5M19 12H9M10 4H5a1 1 0 0 0-1 1v14a1 1 0 0 0 1 1h5" /></>
      )}
    </svg>
  )
}

function AccountPage({ currentUser, onNavigate, onLogout }) {
  const logoutDialogRef = useRef(null)
  const username = currentUser.username
  const displayName = currentUser.display_name || username
  const role = currentUser.is_owner === true ? 'Administrator' : 'Member'

  function handleLogout() {
    logoutDialogRef.current?.close()
    onLogout()
  }

  const actions = [
    { page: 'Your Profile', icon: 'profile', description: 'Manage your profile information' },
    { page: 'Settings', icon: 'settings', description: 'Security, notifications and privacy' },
  ]

  return (
    <section className="woi-account-v3">

      <AccountNavigation
        currentUser={currentUser}
        activePage="Account"
        onNavigate={onNavigate}
      />

      <div className="woi-account-v3-content">
        <h1>Account</h1>

        <div className="woi-account-v3-grid">
          <article className="woi-account-hub woi-account-v3-identity woi-liquid-card">
            <AccountAvatar currentUser={currentUser} className="woi-account-v3-avatar" />

            <div className="woi-account-v3-name">
              <h2>{displayName}</h2>
              <p>@{username}</p>
            </div>

            <span className="woi-account-v3-role">{role}</span>
            <p className="woi-account-v3-session">
              <span aria-hidden="true" />
              Active session
            </p>
          </article>

          <div className="woi-account-v3-actions">
            {actions.map(action => (
              <button key={action.page} type="button"
                className="woi-account-v3-action woi-liquid-card"
                onClick={() => onNavigate(action.page)}>
                <span className="woi-account-v3-action-icon">
                  <ActionIcon name={action.icon} />
                </span>
                <span className="woi-account-v3-action-copy">
                  <strong>{action.page}</strong>
                  <span>{action.description}</span>
                </span>
                <Icon name="arrow" size={25} />
              </button>
            ))}

            <button type="button"
              className="woi-account-v3-action woi-account-v3-logout woi-liquid-card"
              onClick={() => logoutDialogRef.current?.showModal()}>
              <span className="woi-account-v3-action-icon">
                <ActionIcon name="logout" />
              </span>
              <span className="woi-account-v3-action-copy">
                <strong>Logout</strong>
              </span>
              <Icon name="arrow" size={25} />
            </button>
          </div>
        </div>
      </div>

      <dialog ref={logoutDialogRef} className="woi-logout-dialog"
        aria-labelledby="logout-title" aria-describedby="logout-description">
        <h2 id="logout-title">Confirm logout</h2>
        <p id="logout-description">Are you sure you want to log out of your account?</p>
        <div className="woi-logout-actions">
          <button className="neutralCancel" type="button" onClick={() => logoutDialogRef.current?.close()}>
            Cancel
          </button>
          <button type="button" className="woi-confirm-logout" onClick={handleLogout}>
            Yes, logout
          </button>
        </div>
      </dialog>
    </section>
  )
}

export default AccountPage
