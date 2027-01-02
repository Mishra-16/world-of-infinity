import { unlockMessageSound } from '../services/messageNotifications'
import { useEffect, useState } from 'react'
import { authAPI } from '../services/api'

import InfinityJewel from '../components/InfinityJewel'
import logo from '../assets/brand-small.webp?inline'

import './LoginPage.css'

const usernameRegex = /^[A-Za-z0-9_]{3,20}$/
const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

const passwordRegex =
  /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9\s])\S{8,}$/

function FieldError({ message, id }) {
  if (!message) return null

  return (
    <small id={id} className="woi-field-error" role="alert">
      {message}
    </small>
  )
}

function AuthField({
  id,
  label,
  value,
  onChange,
  error,
  autoComplete,
  maxLength,
  passwordField = false,
  help,
}) {
  const [visible, setVisible] = useState(false)

  return (
    <div className="woi-field">

      <label htmlFor={id}>{label}</label>

      <div className="woi-input-wrap">

        <input
          id={id}
          name={id}
          type={
            passwordField
              ? visible ? 'text' : 'password'
              : 'text'
          }
          value={value}
          onChange={onChange}
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          autoComplete={autoComplete}
          maxLength={maxLength}
          aria-invalid={Boolean(error)}
          aria-describedby={
            [
              error ? `${id}-error` : null,
              help ? `${id}-help` : null,
            ].filter(Boolean).join(' ') || undefined
          }
          required
        />

        {passwordField && (
          <button
            type="button"
            className="woi-password-toggle"
            aria-label={
              visible ? 'Hide password' : 'Show password'
            }
            aria-pressed={visible}
            onClick={() => setVisible(!visible)}
          >
            <span
              className={
                `woi-eye ${visible ? 'woi-eye-visible' : ''}`
              }
            />
          </button>
        )}

      </div>

      <FieldError
        id={`${id}-error`}
        message={error}
      />

      {help && (
        <small
          id={`${id}-help`}
          className="woi-field-help"
        >
          {help}
        </small>
      )}

    </div>
  )
}

let prepared = false
function LoginPage({ onLogin }) {
  const [remember, setRemember] = useState(false)
  useEffect(() => {
    if (prepared) return
    prepared = true
    // Wake the service while the visitor fills in the form. No credentials.
    const base = import.meta.env.VITE_API_BASE_URL
    if (base) fetch(base + '/ready/', {
      method:'HEAD', credentials:'omit', signal:AbortSignal.timeout?.(75000)
    }).catch(() => {})
  }, [])
  const [isSignup, setIsSignup] = useState(() => history.state?.signup === true)
  useEffect(() => {
    history.replaceState({ ...history.state, signup: isSignup }, '')
  }, [isSignup])

  const [identifier, setIdentifier] = useState('')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')

  const [errors, setErrors] = useState({})
  const [isLoading, setIsLoading] = useState(false)
  const [notice, setNotice] = useState('')
  const [buttonPulse, setButtonPulse] = useState(false)

  const key = isSignup ? 'signupRetry' : 'loginRetry'
  const [deadlines, setDeadlines] = useState(() => {
    try {
      return {loginRetry:Number(sessionStorage.loginRetry), signupRetry:Number(sessionStorage.signupRetry)}
    } catch { return {} }
  })
  const [now, setNow] = useState(Date.now)
  const deadline = deadlines[key] || 0
  const seconds = Math.max(0, Math.ceil((deadline - now) / 1000))
  const blocked = seconds > 0
  useEffect(() => {
    if (!blocked) return
    const tick = () => setNow(Date.now())
    tick()
    const timer = setInterval(tick, 250)
    document.addEventListener('visibilitychange', tick)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', tick)
    }
  }, [blocked, deadline])

  async function handleSubmit(e) {
    void unlockMessageSound()
    e.preventDefault()

    if (isLoading || blocked) return

    const newErrors = {}
    const cleanIdentifier = identifier.replace(/[\u200B-\u200F\u2060\uFEFF]/g, '').trim()

    if (!cleanIdentifier) {
      newErrors.identifier =
        'Username or email is required.'

    } else if (isSignup) {

      if (cleanIdentifier.includes('@')) {
        if (!emailRegex.test(cleanIdentifier)) {
          newErrors.identifier =
            'Please enter a valid email address.'
        }
      } else if (!usernameRegex.test(cleanIdentifier)) {
        newErrors.identifier =
          'Username must contain 3–20 letters, numbers or underscores.'
      }
    }

    if (!password) {
      newErrors.password = 'Password is required.'

    } else if (
      isSignup &&
      (!passwordRegex.test(password) || password.length > 128)
    ) {
      newErrors.password =
        'Use 8–128 characters with uppercase, lowercase, number and special character.'
    }

    if (isSignup) {
      if (!confirmPassword) {
        newErrors.confirmPassword =
          'Please confirm your password.'

      } else if (password !== confirmPassword) {
        newErrors.confirmPassword =
          'Passwords do not match.'
      }
    }

    setErrors(newErrors)
    setNotice('')

    if (Object.keys(newErrors).length > 0) return

    setIsLoading(true)

    try {
      if (isSignup) {
        await authAPI.register({
          identifier: cleanIdentifier,
          password,
          confirm_password: confirmPassword,
        })

        setIsSignup(false)
        setPassword('')
        setConfirmPassword('')
        setNotice(
          'Account created successfully. Please sign in.'
        )

        return
      }

      const data = await authAPI.login({
        username: cleanIdentifier,
        password,
      })

      onLogin(data, remember)

    } catch (error) {
      const data = error.data || {}
      if (error.status === 429) {
        const delay = error.retrySeconds || Number(String(data.detail).match(/(\d+)\s*seconds?/i)?.[1])
        if (delay > 0) {
          const start = Date.now()
          const until = start + delay * 1000
          try { sessionStorage.setItem(key, String(until)) } catch { /* Keep in memory. */ }
          setNow(start)
          setDeadlines(old => ({...old, [key]:until}))
          return
        }
      }

      const getMessage = (value) =>
        Array.isArray(value) ? value.join(' ') : value

      setErrors({
        identifier: getMessage(
          data.identifier || data.username || data.email
        ),
        password: getMessage(data.password),
        confirmPassword: getMessage(data.confirm_password),
        general:
          (!isSignup && error.status === 401
            ? 'Sign-in failed. Check your username or email and password. Local and live accounts may differ.'
            : getMessage(data.detail)) ||
          getMessage(data.non_field_errors) ||
          (error.status
            ? 'Please check your details and try again.'
            : 'Unable to connect to the server.'),
      })

    } finally {
      setIsLoading(false)
    }
  }

  function switchMode() {
    if (isLoading) return

    setIsSignup(!isSignup)
    setErrors({})
    setNotice('')
    setIdentifier('')
    setPassword('')
    setConfirmPassword('')
    setButtonPulse(false)
  }

  function changeField(field, setter, value) {
    setter(value)

    setErrors((previous) => ({
      ...previous,
      [field]: '',
    }))
  }

  return (
    <main
      className={
        `woi-auth ${isSignup ? 'woi-auth--signup' : ''}`
      }
    >

      <header className="woi-auth-brand">

        <img
          src={logo}
          alt=""
          className="woi-auth-logo"
        />

        <span className="woi-brand-divider" />

        <span>World Of Infinity</span>

      </header>

      <div className="woi-auth-artwork">
        <InfinityJewel />
      </div>

      <section className="woi-auth-card">

        <h1>
          {isSignup ? 'Create account' : 'Sign in'}
        </h1>

        <form
          key={isSignup ? 'signup' : 'login'}
          onSubmit={handleSubmit}
          className="woi-auth-form"
          noValidate
        >

          <AuthField
            id="auth-identifier"
            label="Username or email"
            value={identifier}
            maxLength={254}
            autoComplete="username"
            error={errors.identifier}
            onChange={(e) =>
              changeField(
                'identifier',
                setIdentifier,
                e.target.value
              )
            }
          />

          <AuthField
            id="auth-password"
            label="Password"
            passwordField
            value={password}
            autoComplete={
              isSignup ? 'new-password' : 'current-password'
            }
            error={errors.password}
            help={
              isSignup
                ? '8–128 characters · Uppercase · Lowercase · Number · Special character'
                : null
            }
            onChange={(e) =>
              changeField(
                'password',
                setPassword,
                e.target.value
              )
            }
          />

          {isSignup && (
            <AuthField
              id="auth-confirm-password"
              label="Confirm password"
              passwordField
              value={confirmPassword}
              autoComplete="new-password"
              error={errors.confirmPassword}
              onChange={(e) =>
                changeField(
                  'confirmPassword',
                  setConfirmPassword,
                  e.target.value
                )
              }
            />
          )}

          {!isSignup && <label className="rememberDevice">
            <input type="checkbox" checked={remember} onChange={e => setRemember(e.target.checked)} />
            Keep me signed in on this device
          </label>}
          <FieldError message={blocked ? `Too many attempts. Try again in ${seconds} second${seconds === 1 ? '' : 's'}.` : errors.general} />

          {notice && (
            <small className="woi-auth-notice" role="status">
              {notice}
            </small>
          )}

          <button
            className={
              `woi-auth-submit ${buttonPulse ? 'woi-auth-pulse' : ''}`
            }
            type="submit"
            disabled={isLoading || blocked}
            onClick={() => setButtonPulse(true)}
            onAnimationEnd={() => setButtonPulse(false)}
          >
            {isLoading
              ? (isSignup ? 'Creating account…' : 'Signing in…')
              : isSignup
                ? 'Create account'
                : 'Enter the world of Infinity'}
          </button>

        </form>

        <div className="woi-auth-switch">

          <span>
            {isSignup
              ? 'Already have an account?'
              : 'New here?'}
          </span>

          <button
            type="button"
            onClick={switchMode}
            disabled={isLoading}
          >
            {isSignup ? 'Sign in' : 'Create account'}
          </button>

        </div>

      </section>

      <footer className="woi-auth-credit">
        Developed by <strong>Gaurav Mishra</strong>
      </footer>

    </main>
  )
}

export default LoginPage