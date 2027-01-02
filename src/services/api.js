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

  const rotate = async () => {
    const latest = getSession()
    if (!latest || latest.user.id !== session.user.id) throw new Error('Session changed.')
    if (latest.refresh !== session.refresh) return latest.access
    const response = await fetch(
      `${API_BASE_URL}/auth/token/refresh/`,
      {
        method: 'POST',
        signal: AbortSignal.timeout?.(75000),

        headers: {
          'Content-Type': 'application/json',
        },

        body: JSON.stringify({
          refresh: session.refresh,
        }),
      }
    )

    if (!response.ok) {
      if (
        response.status === 401 ||
        response.status === 400
      ) {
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

    const latestSession = getSession()

    if (latestSession?.refresh !== session.refresh) {
      throw new Error('Session has changed.')
    }

    const updatedSession = {
      ...latestSession,
      access: data.access,
      refresh: data.refresh || latestSession.refresh,
    }

    saveSession(updatedSession)

    return updatedSession.access
  }
  refreshPromise = session.remember && navigator.locks
    ? navigator.locks.request('infinity-refresh', rotate)
    : rotate()

  try {
    return await refreshPromise
  } finally {
    refreshPromise = null
  }
}


// SHARED API REQUEST

export async function apiRequest(
  endpoint,
  {
    method = 'GET',
    body,
    token,
    retry = true,
    authenticated = true,
    responseType = 'json',
    signal,
  } = {}
) {
  if (
    responseType === 'blob' &&
    (
      !authenticated ||
      logoutPending ||
      !getSession()?.user?.id
    )
  ) {
    throw new Error(
      'An active session is required to access chat media.'
    )
  }

  signal?.throwIfAborted()

  const isFormData = body instanceof FormData

  const headers = isFormData
    ? {}
    : {
        'Content-Type': 'application/json',
      }

  const startingSession = authenticated
    ? getSession()
    : null

  const accessToken = authenticated
    ? startingSession?.access || token
    : null

  if (accessToken) {
    headers.Authorization = `Bearer ${accessToken}`
  }

  const response = await fetch(
    `${API_BASE_URL}${endpoint}`,
    {
      method,
      headers,
      signal,

      ...(body !== undefined && {
        body: isFormData
          ? body
          : JSON.stringify(body),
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
    const latestSession = getSession()

    if (
      logoutPending ||
      latestSession?.user?.id !== startingSession?.user?.id
    ) {
      throw new Error('Session has changed.')
    }

    const latestToken = latestSession?.access

    const newToken = latestToken !== accessToken
      ? latestToken
      : await refreshAccessToken()

    if (
      logoutPending ||
      getSession()?.user?.id !== startingSession?.user?.id
    ) {
      throw new Error('Session has changed.')
    }

    return apiRequest(endpoint, {
      method,
      body,
      token: newToken,
      retry: false,
      authenticated,
      responseType,
      signal,
    })
  }

  if (responseType === 'blob' && response.ok) {
    const blob = await response.blob()

    signal?.throwIfAborted()

    if (
      logoutPending ||
      getSession()?.user?.id !== startingSession?.user?.id
    ) {
      throw new Error('Session has changed.')
    }

    return blob
  }

  const data = await response.json().catch(() => null)

  if (!response.ok) {
    const error = new Error(
      typeof data?.detail === 'string'
        ? data.detail
        : Array.isArray(data?.detail)
          ? data.detail
              .filter(item => typeof item === 'string')
              .join(' ')
          : 'Request failed.'
    )

    error.status = response.status
    if (response.status === 429) {
      const retry = response.headers.get('Retry-After')
      error.retrySeconds = Number(retry) || Math.ceil((Date.parse(retry) - Date.now()) / 1000)
    }
    error.data = data

    throw error
  }

  return data
}


// AUTHENTICATION AND PROFILE API

export const authAPI = {

  getPresencePrivacy: () =>
    apiRequest('/auth/privacy/presence/'),

  updatePresencePrivacy: (showOnlineStatus) =>
    apiRequest('/auth/privacy/presence/', {
      method: 'PATCH',

      body: {
        show_online_status: showOnlineStatus,
      },
    }),

  changePassword: (data) =>
    apiRequest('/auth/password/change/', {
      method: 'POST',
      body: data,
    }),

  register: (data) =>
    apiRequest('/auth/register/', {
      method: 'POST',
      body: data,
      authenticated: false,
    }),

  login: (data) =>
    apiRequest('/auth/login/', {
      signal: AbortSignal.timeout?.(75000),
      method: 'POST',
      body: data,
      authenticated: false,
    }),

  getCurrentUser: (token) =>
    apiRequest('/auth/me/', {
      signal: AbortSignal.timeout?.(75000),
      token,
    }),

  updateProfile: (data) =>
    apiRequest('/auth/me/', {
      method: 'PATCH',
      body: data,
    }),

  uploadProfilePicture: (file) => {
    const formData = new FormData()

    formData.append('profile_picture', file)

    return apiRequest('/auth/me/profile-picture/', {
      method: 'POST',
      body: formData,
    })
  },

  removeProfilePicture: () =>
    apiRequest('/auth/me/profile-picture/', {
      method: 'DELETE',
    }),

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

        body: {
          refresh: session.refresh,
        },

        authenticated: false,
        retry: false,
      })

    } finally {
      clearSession()
      logoutPending = false
    }
  },
}


// FRIENDSHIP API

export const friendshipAPI = {

  searchUsers: (query) =>
    apiRequest(
      `/friendships/search/?q=${encodeURIComponent(query.trim())}`
    ),

  sendRequest: (receiverId) =>
    apiRequest('/friendships/request/', {
      method: 'POST',

      body: {
        receiver_id: receiverId,
      },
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


// CHAT MEDIA VALIDATION

const CHAT_MEDIA_LIMITS = {
  image: 10 * 1024 * 1024,
  audio: 10 * 1024 * 1024,
  video: 25 * 1024 * 1024,
}

function buildMediaBody(file, kind, content = '', meta = {}) {

  if (!Object.hasOwn(CHAT_MEDIA_LIMITS, kind)) {
    throw new Error(
      'Choose a photo, voice recording or video.'
    )
  }

  if (!(file instanceof Blob) || file.size <= 0) {
    throw new Error('Choose a non-empty media file.')
  }

  const limit = CHAT_MEDIA_LIMITS[kind]

  if (file.size > limit) {
    throw new Error(
      `File must be no larger than ${limit / (1024 * 1024)} MB.`
    )
  }

  if (
    typeof content !== 'string' ||
    content.length > 2000
  ) {
    throw new Error(
      'Message cannot exceed 2000 characters.'
    )
  }

  const data = new FormData()

  data.append('content', content)
  if (meta.forwarded) data.append('is_forwarded', 'true')
  if (meta.album) data.append('album_id', meta.album)

  data.append('attachment_kind', kind)

  data.append(
    'attachment',
    file,
    file.name || 'attachment'
  )

  return data
}


// Restoration and socket recovery can request the same history simultaneously.
const pendingHistories = new Map()
function loadHistory(path) {
  const key = JSON.stringify([getSession()?.user?.id, path])
  if (!pendingHistories.has(key)) {
    pendingHistories.set(key, apiRequest(path).finally(() => pendingHistories.delete(key)))
  }
  return pendingHistories.get(key)
}

// PERSONAL MESSAGING API

export const messagingAPI = {

  getConversation: (friendId) =>
    loadHistory(`/messaging/personal/${friendId}/`),

  sendMessage: (friendId, content, forwarded = false) =>
    apiRequest(`/messaging/personal/${friendId}/`, {
      method: 'POST',

      body: {
        content, is_forwarded: forwarded,
      },
    }),

  sendAttachment: (
    friendId,
    file,
    kind,
    content = '', meta
  ) =>
    apiRequest(`/messaging/personal/${friendId}/`, {
      method: 'POST',

      body: buildMediaBody(
        file,
        kind,
        content, meta
      ),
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


// GROUP MESSAGING API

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
    loadHistory(`/messaging/groups/${groupId}/messages/`),

  sendMessage: (groupId, content, forwarded = false) =>
    apiRequest(`/messaging/groups/${groupId}/messages/`, {
      method: 'POST',

      body: {
        content, is_forwarded: forwarded,
      },
    }),

  sendAttachment: (
    groupId,
    file,
    kind,
    content = '', meta
  ) =>
    apiRequest(`/messaging/groups/${groupId}/messages/`, {
      method: 'POST',

      body: buildMediaBody(
        file,
        kind,
        content, meta
      ),
    }),

  addMember: (groupId, memberId) =>
    apiRequest(`/messaging/groups/${groupId}/members/`, {
      method: 'POST',

      body: {
        member_id: memberId,
      },
    }),

  removeMember: (groupId, memberId) =>
    apiRequest(
      `/messaging/groups/${groupId}/members/${memberId}/`,
      {
        method: 'DELETE',
      }
    ),
}


// MESSAGE ACTIONS API

export const messageActionAPI = {

  update: (kind, messageId, payload) =>
    apiRequest(
      `/messaging/actions/${kind}/${messageId}/`,
      {
        method: 'POST',
        body: payload,
      }
    ),
}


// PRIVATE MESSAGE ATTACHMENTS API

export const messageAttachmentAPI = {

  get: (kind, messageId, { signal } = {}) => {

    if (
      !['personal', 'group'].includes(kind) ||
      !/^[1-9][0-9]*$/.test(String(messageId))
    ) {
      throw new Error('Invalid attachment request.')
    }

    return apiRequest(
      `/messaging/attachments/${kind}/${messageId}/`,
      {
        responseType: 'blob',
        signal,
      }
    )
  },
}