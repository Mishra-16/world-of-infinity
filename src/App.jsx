import { useEffect, useState, useRef } from 'react'

import './App.css'

import LoginPage from './pages/LoginPage'
import WelcomePage from './pages/WelcomePage'
import DashboardPage from './pages/DashboardPage'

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

function App() {
  const [screen, setScreen] = useState(
    () => getSession() ? 'loading' : 'auth'
  )

  const [session, setSession] = useState(null)

  const logoutInProgress = useRef(false)

  const username = session?.user?.username || ''

  const isAdmin = session?.user?.is_owner === true

  // Restore the authenticated session

  useEffect(() => {
    let cancelled = false

    function handleSessionExpired() {
      clearSession()

      setSession(null)

      setScreen('auth')
    }

    window.addEventListener(
      'infinity:session-expired',
      handleSessionExpired
    )

    async function restoreSession() {
      const storedSession = getSession()

      if (!storedSession) return

      try {
        const user = await authAPI.getCurrentUser()

        if (cancelled) return

        const latestSession = getSession()

        if (!latestSession) return

        const restoredSession = {
          ...latestSession,
          user,
        }

        saveSession(restoredSession)

        setSession(restoredSession)

        setScreen('dashboard')

      } catch {
        if (!cancelled) {
          handleSessionExpired()
        }
      }
    }

    restoreSession()

    return () => {
      cancelled = true

      window.removeEventListener(
        'infinity:session-expired',
        handleSessionExpired
      )
    }
  }, [])

  // Login

  function handleLogin(data) {
    const newSession = {
      user: data.user,
      access: data.access,
      refresh: data.refresh,
    }

    saveSession(newSession)

    setSession(newSession)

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
            color: '#5eead4',
          }}
        >
          Restoring your session...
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
          onEnter={() => setScreen('dashboard')}
        />
      )}

      {screen === 'dashboard' && session?.user && (
        <DashboardPage
          currentUser={session.user}
          username={username}
          isAdmin={isAdmin}
          onLogout={handleLogout}
          onProfileUpdated={handleProfileUpdated}
        />
      )}

    </div>
  )
}

export default App