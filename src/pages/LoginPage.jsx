import { useState } from 'react'
import Brand from '../components/Brand'
import Icon from '../components/Icon'

// Validation rules
const usernameRegex = /^[A-Za-z0-9_]{3,20}$/
const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

const passwordRegex =
  /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9\s])\S{8,}$/

// Reusable validation error
function FieldError({ message }) {
  if (!message) return null

  return (
    <small
      role="alert"
      style={{
        color: '#ff8585',
        fontSize: '11px',
        lineHeight: '1.5',
        marginTop: '2px',
      }}
    >
      {message}
    </small>
  )
}

// Login and Signup Page
function LoginPage({ onLogin }) {
  const [isSignup, setIsSignup] = useState(false)

  const [identifier, setIdentifier] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')

  const [errors, setErrors] = useState({})

  function handleSubmit(e) {
    e.preventDefault()

    const newErrors = {}
    const cleanIdentifier = identifier.trim()

    // USERNAME / EMAIL VALIDATION
    if (!cleanIdentifier) {
      newErrors.identifier = 'Username or email is required.'
    } else if (cleanIdentifier.includes('@')) {
      if (!emailRegex.test(cleanIdentifier)) {
        newErrors.identifier = 'Please enter a valid email address.'
      }
    } else if (!usernameRegex.test(cleanIdentifier)) {
      newErrors.identifier =
        'Username must contain 3–20 letters, numbers or underscores.'
    }

    // PASSWORD VALIDATION
    if (!password) {
      newErrors.password = 'Password is required.'
    } else if (!passwordRegex.test(password)) {
      newErrors.password =
        'Use 8+ characters with uppercase, lowercase, number and special character.'
    }

    // CONFIRM PASSWORD VALIDATION
    if (isSignup) {
      if (!confirmPassword) {
        newErrors.confirmPassword = 'Please confirm your password.'
      } else if (password !== confirmPassword) {
        newErrors.confirmPassword = 'Passwords do not match.'
      }
    }

    setErrors(newErrors)

    // Stop submission if validation fails
    if (Object.keys(newErrors).length > 0) {
      return
    }

    // Frontend demonstration only.
    // Real authentication will be handled by Django later.
    onLogin(cleanIdentifier)
  }

  function switchMode() {
    setIsSignup(!isSignup)
    setErrors({})
    setIdentifier('')
    setPassword('')
    setConfirmPassword('')
  }

  return (
    <main className="auth-page">

      <div className="auth-background">
        <div className="auth-orb orb-one" />
        <div className="auth-orb orb-two" />
        <div className="auth-grid" />
      </div>

      <header className="auth-header">
        <Brand />

        <span className="auth-header-note">
          YOUR WORLD. YOUR CONNECTION.
        </span>
      </header>

      <section className="auth-content">

        <div className="auth-visual">

          <div className="visual-eyebrow">
            <span className="live-dot" />
            A NEW WAY TO CONNECT
          </div>

          <h1>
            Beyond
            <br />
            boundaries<span className="cyan-dot">.</span>
          </h1>

          <p>
            One space. Endless conversations.
            <br />
            Your world of connections starts here.
          </p>

          <div className="visual-decoration">
            <div className="visual-ring ring-one" />
            <div className="visual-ring ring-two" />

            <div className="visual-center">
              <Icon name="infinity" size={54} />
            </div>
          </div>

        </div>

        <div className="auth-card">

          <div className="auth-card-top">

            <span className="section-label">
              {isSignup ? 'CREATE YOUR ACCOUNT' : 'WELCOME BACK'}
            </span>

            <h2>
              {isSignup ? 'Join the infinity.' : 'Enter your world.'}
            </h2>

            <p>
              {isSignup
                ? 'Create an account to begin your journey.'
                : 'Your connections are just one step away.'}
            </p>

          </div>

          <form onSubmit={handleSubmit} noValidate>

            {/* USERNAME / EMAIL */}

            <div className="form-group">

              <label>USERNAME / EMAIL</label>

              <input
                type="text"
                placeholder="Enter username or email address"
                value={identifier}
                maxLength={254}
                autoComplete="username"
                aria-invalid={Boolean(errors.identifier)}
                onChange={(e) => {
                  setIdentifier(e.target.value)
                  setErrors(prev => ({
                    ...prev,
                    identifier: '',
                  }))
                }}
                required
              />

              <FieldError message={errors.identifier} />

            </div>

            {/* PASSWORD */}

            <div className="form-group">

              <label>PASSWORD</label>

              <input
                type="password"
                placeholder="Enter your password"
                value={password}
                autoComplete={
                  isSignup ? 'new-password' : 'current-password'
                }
                aria-invalid={Boolean(errors.password)}
                onChange={(e) => {
                  setPassword(e.target.value)
                  setErrors(prev => ({
                    ...prev,
                    password: '',
                  }))
                }}
                required
              />

              <FieldError message={errors.password} />

              {isSignup && (
                <span
                  style={{
                    color: '#91a4a8',
                    fontSize: '10px',
                    lineHeight: '1.6',
                  }}
                >
                  Minimum 8 characters · Uppercase · Lowercase ·
                  Number · Special character
                </span>
              )}

            </div>

            {/* CONFIRM PASSWORD - SIGNUP ONLY */}

            {isSignup && (
              <div className="form-group">

                <label>CONFIRM PASSWORD</label>

                <input
                  type="password"
                  placeholder="Re-enter your password"
                  value={confirmPassword}
                  autoComplete="new-password"
                  aria-invalid={Boolean(errors.confirmPassword)}
                  onChange={(e) => {
                    setConfirmPassword(e.target.value)
                    setErrors(prev => ({
                      ...prev,
                      confirmPassword: '',
                    }))
                  }}
                  required
                />

                <FieldError message={errors.confirmPassword} />

              </div>
            )}

            {/* SUBMIT BUTTON */}

            <button
              type="submit"
              className="primary-button auth-submit"
            >
              {isSignup ? 'Create account' : 'Enter World of Infinity'}

              <Icon name="arrow" size={18} />
            </button>

          </form>

          {/* SWITCH LOGIN / SIGNUP */}

          <div className="auth-switch">

            {isSignup
              ? 'Already have an account?'
              : "Don't have an account?"}

            <button
              type="button"
              onClick={switchMode}
            >
              {isSignup ? 'Sign in' : 'Create account'}
            </button>

          </div>

          <div className="auth-security">
            <Icon name="shield" size={15} />

            <span>YOUR SPACE. YOUR CONNECTIONS.</span>
          </div>

        </div>

      </section>

      <footer className="auth-footer">

        <span>© 2026 WORLD OF INFINITY</span>

        <span className="creator-credit">
          Designed &amp; Developed by{' '}
          <strong>Gaurav Mishra</strong>
        </span>

        <span>CONNECT WITHOUT LIMITS</span>

      </footer>

    </main>
  )
}

export default LoginPage
