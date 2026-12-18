import { useEffect, useState, useRef } from 'react'
import './App.css'

import LoginPage from './pages/LoginPage'
import WelcomePage from './pages/WelcomePage'
import DashboardPage from './pages/DashboardPage'

import { authAPI } from './services/api'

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

  async function handleLogout() {
  if (logoutInProgress.current) return

  logoutInProgress.current = true

  try {
    await authAPI.logout()
  } catch {
    console.warn('Server-side logout could not be confirmed.')
  } finally {
    clearSession()
    setSession(null)
    setScreen('auth')
    logoutInProgress.current = false
  }
}

  return (
    <div className="app-shell">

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
        <LoginPage onLogin={handleLogin} />
      )}

      {screen === 'welcome' && (
        <WelcomePage
          username={username}
          onEnter={() => setScreen('dashboard')}
        />
      )}

      {screen === 'dashboard' && (
        <DashboardPage
          username={username}
          isAdmin={isAdmin}
          onLogout={handleLogout}
        />
      )}

    </div>
  )
}

export default App