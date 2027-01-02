import { useEffect, useState, useRef } from 'react'

import './App.css'

import LoginPage from './pages/LoginPage'
import WelcomePage from './pages/WelcomePage'
import { lazy, Suspense } from 'react'
const loadDashboard = () => import('./pages/DashboardPage')
const DashboardPage = lazy(loadDashboard)

import { authAPI } from './services/api'

import CrystalInteractions from './components/CrystalInteractions'

import './SearchCrystal.css'
import './GemstoneCards.css'
import './ResponsiveLayout.css'
import './AccountGlass.css'

import {
  getSession,
  saveSession,
  clearSession,
} from './services/session'

function preparePortrait(user) {
  if (!user?.profile_picture) return
  try {
    const api = new URL(import.meta.env.VITE_API_BASE_URL || '/', location.origin)
    const image = new Image()
    image.fetchPriority = 'high'
    image.src = new URL(user.profile_picture, api.origin).href
  } catch { /* Invalid photo URLs must not interrupt authentication. */ }
}

function App() {
  const [screen, setScreen] = useState(
    () => getSession() ? 'loading' : 'auth'
  )

  const [session, setSession] = useState(null)

  const logoutInProgress = useRef(false)
  const [restoreError, setRestoreError] = useState('')
const [restoreAttempt, setRestoreAttempt] = useState(0)

  const username = session?.user?.username || ''

  const isAdmin = session?.user?.is_owner === true

  // Prepare the first dashboard even when we skip login on return.
  useEffect(() => {
    if (!getSession()) return
    preparePortrait(getSession().user)
    void loadDashboard().catch(() => {})
    const art = import.meta.glob('./assets/q-*.webp', {eager:true, import:'default'})
    for (const url of Object.values(art)) {
      const image = new Image()
      image.fetchPriority = 'low'
      image.src = url
    }
  }, [])

  // Restore the authenticated session

useEffect(() => {
  let cancelled = false
  let retryTimer

  function handleSessionExpired() {
    clearTimeout(retryTimer)
    clearSession()
    setSession(null)
    setScreen('auth')
  }

  window.addEventListener(
    'infinity:session-expired',
    handleSessionExpired
  )

  async function restoreSession(attempt = 0) {
    if (cancelled) return

    const storedSession = getSession()

    if (!storedSession) return

    try {
      const user = await authAPI.getCurrentUser()

      if (cancelled) return

      const latestSession = getSession()

      if (!latestSession) {
        handleSessionExpired()
        return
      }

      const restoredSession = {
        ...latestSession,
        user,
      }

      preparePortrait(user)
      saveSession(restoredSession)

      setSession(restoredSession)
      setRestoreError('')
      setScreen(history.state?.welcomeUser === user.id ? 'welcome' : 'dashboard')

    } catch (error) {
      if (cancelled) return

      if (!getSession()) {
        handleSessionExpired()
        return
      }

      const temporaryFailure =
        !error.status ||
        error.status === 408 ||
        error.status === 429 ||
        error.status >= 500

      if (temporaryFailure && attempt < 3) {
        const delay = error.status === 429
          ? 60000
          : 1500 * (2 ** attempt)

        retryTimer = setTimeout(
          () => restoreSession(attempt + 1),
          delay
        )

        return
      }

      setRestoreError(
        'Unable to restore your session. Please retry.'
      )
    }
  }

  restoreSession()

  return () => {
    cancelled = true
    clearTimeout(retryTimer)

    window.removeEventListener(
      'infinity:session-expired',
      handleSessionExpired
    )
  }

}, [restoreAttempt])

  // Login

  function handleLogin(data, remember) {
    const newSession = {
      user: data.user,
      access: data.access,
      refresh: data.refresh,
    }

    void loadDashboard().catch(() => {})
    preparePortrait(data.user)
    saveSession(newSession, remember)

    setSession(newSession)

    history.replaceState({ ...history.state, welcomeUser: data.user.id, signup: false, groupView: null, profileDraft:null }, '')
    setScreen('welcome')
  }

  // Synchronize updated profile with the active session

  function handleProfileUpdated(updatedUser, changedFields) {
    const latestSession = getSession()

    if (
      logoutInProgress.current ||
      !latestSession?.user ||
      latestSession.user.id !== updatedUser?.id
    ) {
      return false
    }

    const allowedFields = [
      'username',
      'display_name',
      'about',
      'profile_picture',
    ]

    const fields = changedFields.filter(
      (field) => allowedFields.includes(field)
    )

    if (
      !fields.length ||
      fields.some(
        (field) => !Object.hasOwn(updatedUser, field)
      )
    ) {
      return false
    }

    const updatedProfile = {
      ...latestSession.user,
    }

    for (const field of fields) {
      updatedProfile[field] = updatedUser[field]
    }

    const updatedSession = {
      ...latestSession,
      user: updatedProfile,
    }

    saveSession(updatedSession)

    setSession(updatedSession)

    return true
  }

  // Logout

  async function handleLogout() {
    if (logoutInProgress.current) return

    logoutInProgress.current = true

    try {
      await authAPI.logout()

    } catch {
      console.warn(
        'Server-side logout could not be confirmed.'
      )

    } finally {
      clearSession()

      setSession(null)

      setScreen('auth')

      logoutInProgress.current = false
    }
  }

  return (
    <div className="app-shell">

      <CrystalInteractions />

      {screen === 'loading' && (
        <div
          role="status"
          style={{
            minHeight: '100vh',
            display: 'grid',
            placeItems: 'center',
            color: '#fff1db', background: '#27140d',
          }}
        >
          <div style={{ textAlign: 'center' }}>
            <p>
              {restoreError || 'Restoring your session…'}
            </p>

            {restoreError && (
              <button
                type="button"
                onClick={() => {
                  setRestoreError('')
                  setRestoreAttempt(value => value + 1)
                }}
              >
                Retry connection
              </button>
            )}
          </div>
        </div>
      )}

      {screen === 'auth' && (
        <LoginPage
          onLogin={handleLogin}
        />
      )}

      {screen === 'welcome' && (
        <WelcomePage
          username={username}
          onEnter={() => {
            history.replaceState({ ...history.state, welcomeUser: null }, '')
            setScreen('dashboard')
          }}
        />
      )}

      {screen === 'dashboard' && session?.user && (
        <Suspense fallback={<div role="status" aria-label="Opening dashboard" />} >
        <DashboardPage
          currentUser={session.user}
          username={username}
          isAdmin={isAdmin}
          onLogout={handleLogout}
          onProfileUpdated={handleProfileUpdated}
        />
        </Suspense>
      )}

    </div>
  )
}

export default App