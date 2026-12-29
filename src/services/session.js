import { forgetLocation } from './dashboardLocation'
import { clearChatMedia } from './chatMediaCache'
const SESSION_KEY = 'infinity_auth_session'

export function saveSession(session) {
  sessionStorage.setItem(
    SESSION_KEY,
    JSON.stringify(session)
  )
}

export function getSession() {
  try {
    const stored = sessionStorage.getItem(SESSION_KEY)

    if (!stored) return null

    const session = JSON.parse(stored)

    if (!session.access || !session.refresh) {
      clearSession()
      return null
    }

    return session
  } catch {
    clearSession()
    return null
  }
}

export function clearSession() {
  forgetLocation()
  clearChatMedia()
  sessionStorage.removeItem(SESSION_KEY)
}