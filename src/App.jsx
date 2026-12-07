import { useState } from 'react'
import './App.css'

import LoginPage from './pages/LoginPage'
import WelcomePage from './pages/WelcomePage'
import DashboardPage from './pages/DashboardPage'

// Main application controller
function App() {
  const [screen, setScreen] = useState('auth')
  const [username, setUsername] = useState('')

  function handleLogin(user) {
    setUsername(user)
    setScreen('welcome')
  }

  return (
    <div className="app-shell">

      {/* Login / Signup */}
      {screen === 'auth' && (
        <LoginPage onLogin={handleLogin} />
      )}

      {/* Welcome screen */}
      {screen === 'welcome' && (
        <WelcomePage
          username={username}
          onEnter={() => setScreen('dashboard')}
        />
      )}

      {/* Main Dashboard */}
      {screen === 'dashboard' && (
        <DashboardPage username={username} />
      )}

    </div>
  )
}

export default App