import { forgetLocation } from './dashboardLocation'
import { clearChatMedia } from './chatMediaCache'
const SESSION_KEY = 'infinity_auth_session'
const DEVICE_KEY = 'infinity_remembered_session'

function remembered() {
  try {
    return JSON.parse(localStorage.getItem(DEVICE_KEY))
  } catch { return null }
}

// Never silently switch the account of an already open dashboard.
let deviceOwner = remembered()?.user?.id
window.addEventListener('storage', event => {
  if ((event.key === DEVICE_KEY || event.key === null) &&
      deviceOwner && !sessionStorage.getItem(SESSION_KEY) &&
      remembered()?.user?.id !== deviceOwner) {
    clearChatMedia()
    forgetLocation()
    window.location.reload()
  }
})

export function saveSession(session, remember = session.remember) {
  if (remember) {
    try {
      localStorage.setItem(DEVICE_KEY, JSON.stringify({...session, remember:true}))
      deviceOwner = session.user.id
      sessionStorage.removeItem(SESSION_KEY)
      return
    } catch { /* Private storage may only allow the current tab. */ }
  }
  sessionStorage.setItem(SESSION_KEY, JSON.stringify({...session, remember:false}))
}

export function getSession() {
  try {
    const tab = sessionStorage.getItem(SESSION_KEY)
    const session = tab ? JSON.parse(tab) : remembered()
    if (!tab && session?.user?.id !== deviceOwner) return null
    return session?.access && session?.refresh ? session : null
  } catch { return null }
}

export function clearSession() {
  try { history.replaceState({...history.state, profileDraft:null, groupView:null}, '') }
  catch { /* Continue clearing credentials if history is unavailable. */ }
  forgetLocation()
  clearChatMedia()
  if (!sessionStorage.getItem(SESSION_KEY) && deviceOwner && remembered()?.user?.id === deviceOwner) {
    localStorage.removeItem(DEVICE_KEY)
  }
  sessionStorage.removeItem(SESSION_KEY)
  deviceOwner = undefined
}
