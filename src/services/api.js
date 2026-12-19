import {
  getSession,
  saveSession,
  clearSession,
} from './session'

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL

let refreshPromise = null
let logoutPending = false

async function refreshAccessToken() {
  if (logoutPending) {
    throw new Error('Logout in progress.')
  }

  if (refreshPromise) return refreshPromise

  const session = getSession()

  if (!session?.refresh) {
    throw new Error('Session expired.')
  }

  refreshPromise = (async () => {
    const response = await fetch(
      `${API_BASE_URL}/auth/token/refresh/`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          refresh: session.refresh,
        }),
      }
    )

    if (!response.ok) {
      if (response.status === 401 || response.status === 400) {
        if (getSession()?.refresh === session.refresh) {
          clearSession()
          window.dispatchEvent(
            new Event('infinity:session-expired')
          )
        }
      }

      throw new Error('Unable to refresh session.')
    }

    const data = await response.json()

    if (getSession()?.refresh !== session.refresh) {
      throw new Error('Session has changed.')
    }

    const updatedSession = {
      ...session,
      access: data.access,
      refresh: data.refresh || session.refresh,
    }

    saveSession(updatedSession)

    return updatedSession.access
  })()

  try {
    return await refreshPromise
  } finally {
    refreshPromise = null
  }
}

export async function apiRequest(
  endpoint,
  {
    method = 'GET',
    body,
    token,
    retry = true,
    authenticated = true,
  } = {}
) {
  const headers = {
    'Content-Type': 'application/json',
  }

  const accessToken = authenticated
    ? getSession()?.access || token
    : null

  if (accessToken) {
    headers.Authorization = `Bearer ${accessToken}`
  }

  const response = await fetch(
    `${API_BASE_URL}${endpoint}`,
    {
      method,
      headers,
      ...(body !== undefined && {
        body: JSON.stringify(body),
      }),
    }
  )

  if (
    response.status === 401 &&
    retry &&
    authenticated &&
    accessToken &&
    getSession()?.refresh
  ) {
    const latestToken = getSession()?.access

    const newToken = latestToken !== accessToken
      ? latestToken
      : await refreshAccessToken()

    return apiRequest(endpoint, {
      method,
      body,
      token: newToken,
      retry: false,
      authenticated,
    })
  }

  const data = await response.json().catch(() => null)

  if (!response.ok) {
    const error = new Error(
      typeof data?.detail === 'string'
        ? data.detail
        : 'Request failed.'
    )

    error.status = response.status
    error.data = data

    throw error
  }

  return data
}

export const authAPI = {
  register: (data) =>
    apiRequest('/auth/register/', {
      method: 'POST',
      body: data,
      authenticated: false,
    }),

  login: (data) =>
    apiRequest('/auth/login/', {
      method: 'POST',
      body: data,
      authenticated: false,
    }),

  getCurrentUser: (token) =>
    apiRequest('/auth/me/', { token }),

    refreshToken: (refresh) =>
    apiRequest('/auth/token/refresh/', {
      method: 'POST',
      body: { refresh },
      authenticated: false,
    }),

  logout: async () => {
  if (logoutPending) return

  logoutPending = true

  try {
    if (refreshPromise) {
      await refreshPromise.catch(() => null)
    }

    const session = getSession()

    if (!session?.refresh) return

    return await apiRequest('/auth/logout/', {
      method: 'POST',
      body: { refresh: session.refresh },
      authenticated: false,
      retry: false,
    })
  } finally {
    clearSession()
    logoutPending = false
  }
},
}

export const friendshipAPI = {
  searchUsers: (query) =>
    apiRequest(
      `/friendships/search/?q=${encodeURIComponent(query.trim())}`
    ),

  sendRequest: (receiverId) =>
    apiRequest('/friendships/request/', {
      method: 'POST',
      body: { receiver_id: receiverId },
    }),

  getRequests: () =>
    apiRequest('/friendships/requests/'),

  getFriends: () =>
    apiRequest('/friendships/friends/'),

  getPendingApprovals: () =>
    apiRequest('/friendships/approvals/'),

  reviewRequest: (requestId, decision) =>
    apiRequest(`/friendships/approvals/${requestId}/`, {
      method: 'POST',
      body: { decision },
    }),
}

export const messagingAPI = {
  getConversation: (friendId) =>
    apiRequest(`/messaging/personal/${friendId}/`),

  sendMessage: (friendId, content) =>
    apiRequest(`/messaging/personal/${friendId}/`, {
      method: 'POST',
      body: { content },
    }),

    markAsRead: (friendId, messageIds) =>
    apiRequest(`/messaging/personal/${friendId}/read/`, {
      method: 'POST',
      body: {
        message_ids: messageIds,
      },
    }),

  getUnreadCount: () =>
    apiRequest('/messaging/unread/'),
}

export const groupAPI = {
  getGroups: () =>
    apiRequest('/messaging/groups/'),

  createGroup: (name, memberIds) =>
    apiRequest('/messaging/groups/', {
      method: 'POST',
      body: {
        name,
        member_ids: memberIds,
      },
    }),

  getMessages: (groupId) =>
    apiRequest(`/messaging/groups/${groupId}/messages/`),

  sendMessage: (groupId, content) =>
    apiRequest(`/messaging/groups/${groupId}/messages/`, {
      method: 'POST',
      body: { content },
    }),

  addMember: (groupId, memberId) =>
    apiRequest(`/messaging/groups/${groupId}/members/`, {
      method: 'POST',
      body: { member_id: memberId },
    }),

  removeMember: (groupId, memberId) =>
    apiRequest(
      `/messaging/groups/${groupId}/members/${memberId}/`,
      { method: 'DELETE' }
    ),
}