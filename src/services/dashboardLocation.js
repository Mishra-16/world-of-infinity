const key = 'infinity_dashboard_location'
const pages = ['Overview','Messages','Groups','Friends','Find people','Account','Your Profile','Settings','Admin approvals']
const id = value => Number.isSafeInteger(value) && value > 0 ? value : null

export function readLocation(userId, isAdmin) {
  const home = { page: 'Overview', friend: null, group: null }
  try {
    const saved = JSON.parse(sessionStorage.getItem(key))
    if (saved?.userId !== userId || !pages.includes(saved.page) ||
        (saved.page === 'Admin approvals' && !isAdmin)) return home
    return { page: saved.page,
      friend: saved.page === 'Messages' ? id(saved.friend) : null,
      group: saved.page === 'Groups' ? id(saved.group) : null }
  } catch { return home }
}

export function rememberLocation(userId, page, friend, group) {
  try {
    sessionStorage.setItem(key, JSON.stringify({ userId, page,
      friend: page === 'Messages' ? id(friend) : null,
      group: page === 'Groups' ? id(group) : null }))
  } catch { /* Navigation still works without storage. */ }
}

export function forgetLocation() {
  try { sessionStorage.removeItem(key) } catch { /* Storage unavailable. */ }
}
