import { useState, useEffect, useRef, useCallback } from 'react'
import Brand from '../components/Brand'
import Icon from '../components/Icon'
import UserCard from '../components/UserCard'
import AdminApprovalsPage from './AdminApprovalsPage'
import MessagesPage from './MessagesPage'
import GroupsPage from './GroupsPage'
import GroupChatPage from './GroupChatPage'
import SettingsPage from './SettingsPage'
import { friendshipAPI, messagingAPI, groupAPI } from '../services/api'
import { connectChatSocket } from '../services/websocket'

// Convert personal messages into frontend format
function formatPersonalMessage(item) {
  return {
    id: item.id,
    text: item.content,
    sender: item.sender.username,
    receiver: item.receiver.username,
    isRead: item.is_read,
    isDelivered: item.is_delivered === true || item.is_read === true,
    createdAt: item.created_at,
    time: new Date(item.created_at).toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit',
    }),
  }
}

// Merge messages without duplicates
function mergePersonalMessages(existing, incoming) {
  const messages = new Map()

  for (const message of [...existing, ...incoming]) {
    const previous = messages.get(message.id)

    messages.set(message.id, {
      ...message,
      isRead: Boolean(previous?.isRead || message.isRead),
      isDelivered: Boolean(
        previous?.isDelivered || message.isDelivered ||
        previous?.isRead || message.isRead
      ),
    })
  }

  return [...messages.values()].sort(
    (a, b) =>
      new Date(a.createdAt) - new Date(b.createdAt) ||
      a.id - b.id
  )
}

function formatGroupMessage(item) {
  return {
    id: item.id,
    groupId: item.group,
    sender: item.sender.username,
    text: item.content,
    createdAt: item.created_at,
    time: new Date(item.created_at).toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit',
    }),
  }
}

function mergeGroupMessages(existing, incoming) {
  const messages = new Map()

  for (const message of [...existing, ...incoming]) {
    messages.set(message.id, message)
  }

  return [...messages.values()].sort(
    (a, b) =>
      new Date(a.createdAt) - new Date(b.createdAt) ||
      a.id - b.id
  )
}

// Dashboard navigation
const navigation = [
  { label: 'Overview', icon: 'sparkle' },
  { label: 'Messages', icon: 'message' },
  { label: 'Find people', icon: 'search' },
  { label: 'Friends', icon: 'users' },
  { label: 'Groups', icon: 'hash' },
  { label: 'Admin approvals', icon: 'shield' },
]

// Dashboard component
function DashboardPage({
  username,
  isAdmin = false,
  onLogout,
}) {
  const [activePage, setActivePage] = useState('Overview')
  const [mobileMenu, setMobileMenu] = useState(false)
const [searchQuery, setSearchQuery] = useState('')
  // Find People states
  const [searchResult, setSearchResult] = useState({
    query: '',
    users: [],
    error: '',
  })
const [friendshipData, setFriendshipData] = useState({
  requests: [],
  friends: [],
  approvals: [],
})

const [friendshipError, setFriendshipError] = useState('')
const [friendshipBusy, setFriendshipBusy] = useState(false)
const [friendshipVersion, setFriendshipVersion] = useState(0)

  // Store separate conversation histories
const [conversations, setConversations] = useState({})
const [receiptById, setReceiptById] = useState({})
const [typingBySource, setTypingBySource] = useState({})

const socketRef = useRef(null)
const deliveryAttempts = useRef(new Map())
const readRequests = useRef(new Set())

const sendTyping = useCallback((receiverId, isTyping) => {
  return socketRef.current?.send({
    type: 'typing',
    receiver_id: receiverId,
    is_typing: isTyping,
  }) ?? false
}, [])
const [unreadCount, setUnreadCount] = useState(0)
const [connectionVersion, setConnectionVersion] = useState(0)
const [presenceByUser, setPresenceByUser] = useState({})
const [socketStatus, setSocketStatus] = useState('connecting')
const unreadRequestVersion = useRef(0)

const refreshUnreadCount = useCallback(async () => {
  const version = ++unreadRequestVersion.current

  try {
    const data = await messagingAPI.getUnreadCount()

    if (version === unreadRequestVersion.current) {
      setUnreadCount(data.unread_count)
    }
  } catch {
    if (version === unreadRequestVersion.current) {
      setFriendshipError('Unable to synchronize unread messages.')
    }
  }
}, [])
const [selectedUsername, setSelectedUsername] = useState('')
const [isTabVisible, setIsTabVisible] = useState(
  () => document.visibilityState === 'visible'
)
// Store created groups
const [groups, setGroups] = useState([])
const [selectedGroupId, setSelectedGroupId] = useState(null)
const [groupConversations, setGroupConversations] = useState({})

const selectedGroup = groups.find(
  (group) =>
    group.id === selectedGroupId &&
    group.members.includes(username)
)

// Search real registered users through Django
const filteredUsers =
  searchResult.query === searchQuery.trim()
    ? searchResult.users.map((user) => ({
        ...user,
        isOnline:
          socketStatus === 'connected'
            ? presenceByUser[user.id] ?? null
            : null,
      }))
    : []

const searchError =
  searchResult.query === searchQuery.trim()
    ? searchResult.error
    : ''

useEffect(() => {
  const query = searchQuery.trim()

  if (!query) return

  let cancelled = false

  const timer = setTimeout(async () => {
    try {
      const users = await friendshipAPI.searchUsers(query)

      if (!cancelled) {
        setSearchResult({
          query,
          users: users.map((user) => ({
            id: user.id,
            username: user.username,
            displayName: user.display_name || user.username,
            isOnline: false,
          })),
          error: '',
        })
      }
    } catch {
      if (!cancelled) {
        setSearchResult({
          query,
          users: [],
          error: 'Unable to search users. Please try again.',
        })
      }
    }
  }, 350)

  return () => {
    cancelled = true
    clearTimeout(timer)
  }
}, [searchQuery])

// Convert Django users into frontend user objects
function normalizeUser(user) {
  return {
    id: user.id,
    username: user.username,
    displayName: user.display_name || user.username,
    isOnline:
      socketStatus === 'connected'
        ? presenceByUser[user.id] ?? null
        : null,
  }
}

// Load actual friendship data from Django
useEffect(() => {
  let cancelled = false

  async function loadFriendships() {
    try {
      const [requests, friends, approvals] = await Promise.all([
        friendshipAPI.getRequests(),
        friendshipAPI.getFriends(),
        isAdmin
          ? friendshipAPI.getPendingApprovals()
          : Promise.resolve([]),
      ])

      if (!cancelled) {
        setFriendshipData({
          requests,
          friends,
          approvals,
        })

        setFriendshipError('')
      }
    } catch {
      if (!cancelled) {
        setFriendshipError('Unable to load friendship data.')
      }
    }
  }

  loadFriendships()

  return () => {
    cancelled = true
  }
}, [isAdmin, activePage, friendshipVersion])

// Approved friends from PostgreSQL
const approvedFriends =
  friendshipData.friends.map(normalizeUser)

// Pending requests sent by the current user
const sentRequests = friendshipData.requests
  .filter(
    (request) =>
      request.sender.username === username &&
      request.status === 'pending'
  )
  .map((request) => normalizeUser(request.receiver))

// Derive friendship statuses from backend data
const requestStatuses = {}

friendshipData.requests.forEach((request) => {
  if (request.status !== 'pending') return

  const otherUser =
    request.sender.username === username
      ? request.receiver
      : request.sender

  requestStatuses[otherUser.username] = 'pending'
})

approvedFriends.forEach((user) => {
  requestStatuses[user.username] = 'accepted'
})

// Owner approval queue
const pendingApprovals = friendshipData.approvals.map(
  (request) => ({
    id: request.id,
    sender: request.sender.username,
    receiver: request.receiver.username,
  })
)

// Extract backend error messages
function getFriendshipError(error) {
  const detail = error.data?.detail

  if (Array.isArray(detail)) {
    return detail.join(' ')
  }

  return typeof detail === 'string'
    ? detail
    : error.message || 'Something went wrong.'
}

// Send an actual friend request
async function handleAddFriend(targetUsername) {
  if (friendshipBusy) return

  const targetUser = filteredUsers.find(
    (user) => user.username === targetUsername
  )

  if (!targetUser || targetUsername === username) return

  if (
    requestStatuses[targetUsername] === 'pending' ||
    requestStatuses[targetUsername] === 'accepted'
  ) {
    return
  }

  setFriendshipBusy(true)
  setFriendshipError('')

  try {
    const request = await friendshipAPI.sendRequest(
      targetUser.id
    )

    setFriendshipData((previous) => ({
      ...previous,
      requests: [request, ...previous.requests],
    }))

    setFriendshipVersion((previous) => previous + 1)
  } catch (error) {
    setFriendshipError(getFriendshipError(error))
  } finally {
    setFriendshipBusy(false)
  }
}

// Review requests through the owner-only API
async function handleReviewRequest(requestId, decision) {
  if (!isAdmin || friendshipBusy) return

  setFriendshipBusy(true)
  setFriendshipError('')

  try {
    await friendshipAPI.reviewRequest(requestId, decision)

    setFriendshipData((previous) => ({
      ...previous,
      approvals: previous.approvals.filter(
        (request) => request.id !== requestId
      ),
    }))

    setFriendshipVersion((previous) => previous + 1)
  } catch (error) {
    setFriendshipError(getFriendshipError(error))
  } finally {
    setFriendshipBusy(false)
  }
}

// Approve a pending friend request
function handleApproveRequest(requestId) {
  return handleReviewRequest(requestId, 'accepted')
}

// Reject a pending friend request
function handleRejectRequest(requestId) {
  return handleReviewRequest(requestId, 'rejected')
}

// Track browser tab visibility
useEffect(() => {
  function handleVisibilityChange() {
    setIsTabVisible(
      document.visibilityState === 'visible'
    )
  }

  document.addEventListener(
    'visibilitychange',
    handleVisibilityChange
  )

  return () => {
    document.removeEventListener(
      'visibilitychange',
      handleVisibilityChange
    )
  }
}, [])

// Connect authenticated real-time messaging
useEffect(() => {
  let cancelled = false
  let receiptTimer
  const typingTimers = new Map()
  const disconnect = connectChatSocket({
    onStatus: (status) => {
    if (cancelled) return

    setSocketStatus(status)

    if (status !== 'connected') {
      setPresenceByUser({})
      setTypingBySource({})
      deliveryAttempts.current.clear()

      for (const timer of typingTimers.values()) {
        clearTimeout(timer)
      }

      typingTimers.clear()
    }
  },

  onEvent: (event) => {
      if (cancelled) return

      if (event.type === 'authenticated') {
        setConnectionVersion((previous) => previous + 1)
        refreshUnreadCount()
        return
      }

      if (event.type === 'typing_update') {
        if (!Number.isInteger(event.user_id) ||
            typeof event.source !== 'string') return

        const key = `${event.user_id}:${event.source}`

        clearTimeout(typingTimers.get(key))

        function removeTyping() {
          typingTimers.delete(key)

          setTypingBySource((previous) => {
            const next = { ...previous }
            delete next[key]
            return next
          })
        }

        if (event.is_typing !== true) {
          removeTyping()
          return
        }

        setTypingBySource((previous) => ({
          ...previous,
          [key]: event.user_id,
        }))

        typingTimers.set(
          key, setTimeout(removeTyping, 5000)
        )

        return
      }

      if (event.type === 'personal_receipt') {
        const id = event.message_id

        if (!Number.isInteger(id)) return

        setReceiptById((previous) => ({
          ...previous,
          [id]: {
            isDelivered: Boolean(
              previous[id]?.isDelivered ||
              event.is_delivered || event.is_read
            ),
            isRead: Boolean(
              previous[id]?.isRead || event.is_read
            ),
          },
        }))

        if (event.is_read === true) {
          clearTimeout(receiptTimer)
          receiptTimer = setTimeout(refreshUnreadCount, 200)
        }

        return
      }

      if (event.type === 'presence_snapshot') {
  if (!Array.isArray(event.users)) return

  const snapshot = {}

  for (const user of event.users) {
    snapshot[user.user_id] = user.is_online === true
  }

  setPresenceByUser(snapshot)
  return
}

if (event.type === 'presence_update') {
  if (!event.user_id) return

  setPresenceByUser((previous) => ({
    ...previous,
    [event.user_id]: event.is_online === true,
  }))

  return
}

      if (event.type === 'group_message') {
  const item = event.message

  if (!item?.id || !item?.group || !item?.sender) {
    return
  }

  const message = formatGroupMessage(item)

  setGroupConversations((previous) => ({
    ...previous,
    [message.groupId]: mergeGroupMessages(
      previous[message.groupId] || [],
      [message]
    ),
  }))

  return
}

      if (event.type !== 'personal_message') return

      const item = event.message

      if (!item?.sender || !item?.receiver) return

      if (
        item.sender.username !== username &&
        item.receiver.username !== username
      ) {
        return
      }

      const targetUsername =
        item.sender.username === username
          ? item.receiver.username
          : item.sender.username

      const message = formatPersonalMessage(item)

      setConversations((previous) => ({
        ...previous,
        [targetUsername]: mergePersonalMessages(
          previous[targetUsername] || [],
          [message]
        ),
      }))

      refreshUnreadCount()
    },
  })

  socketRef.current = disconnect

  return () => {
    cancelled = true
    socketRef.current = null
    clearTimeout(receiptTimer)

    for (const timer of typingTimers.values()) {
      clearTimeout(timer)
    }

    typingTimers.clear()
    disconnect()
  }
}, [username, refreshUnreadCount])

// Synchronize unread message count
useEffect(() => {
  const timer = setTimeout(() => {
    refreshUnreadCount()
  }, 0)

  return () => {
    clearTimeout(timer)
    unreadRequestVersion.current += 1
  }
}, [activePage, refreshUnreadCount])

// Confirm messages received by this client
useEffect(() => {
  if (socketStatus !== 'connected') return

  function acknowledgeDelivery() {
    const now = Date.now()
    let sent = 0

    for (const history of Object.values(conversations)) {
      for (const item of history) {
        if (item.receiver !== username) continue

        if (
          item.isDelivered || item.isRead ||
          receiptById[item.id]?.isDelivered ||
          receiptById[item.id]?.isRead
        ) {
          deliveryAttempts.current.delete(item.id)
          continue
        }

        const last = deliveryAttempts.current.get(item.id)

        if (last !== undefined && now - last < 5000) {
          continue
        }

        if (socketRef.current?.send({
          type: 'delivery_ack',
          message_id: item.id,
        })) {
          deliveryAttempts.current.set(item.id, now)
          sent += 1

          if (sent >= 100) return
        }
      }
    }
  }

  acknowledgeDelivery()

  const timer = setInterval(acknowledgeDelivery, 5000)

  return () => clearInterval(timer)
}, [conversations, receiptById, socketStatus, username])

// Automatically mark visible conversation messages as read
useEffect(() => {
  if (
    activePage !== 'Messages' ||
    !selectedUsername ||
    !isTabVisible
  ) return

  const friend = friendshipData.friends.find(
    (user) => user.username === selectedUsername
  )

  if (!friend) return

  const ids = (conversations[selectedUsername] || [])
    .filter((item) =>
      item.sender === selectedUsername &&
      !item.isRead &&
      !receiptById[item.id]?.isRead &&
      !readRequests.current.has(item.id)
    )
    .map((item) => item.id)
    .slice(0, 200)

  if (!ids.length) return

  const pending = readRequests.current

  ids.forEach((id) => pending.add(id))

  async function synchronizeReadStatus() {
    try {
      if (document.visibilityState !== 'visible') return

      await messagingAPI.markAsRead(friend.id, ids)

      setReceiptById((previous) => {
        const next = { ...previous }

        for (const id of ids) {
          next[id] = {
            isRead: true,
            isDelivered: true,
          }
        }

        return next
      })

      await refreshUnreadCount()

    } catch {
      setFriendshipError('Unable to synchronize read status.')
    } finally {
      ids.forEach((id) => pending.delete(id))
    }
  }

  synchronizeReadStatus()
}, [
  activePage,
  selectedUsername,
  isTabVisible,
  conversations,
  friendshipData.friends,
  receiptById,
  refreshUnreadCount,
])

// Recover missed messages after WebSocket reconnection
useEffect(() => {
  if (connectionVersion === 0) return

  let cancelled = false

  async function recoverMessages() {
    try {
      const friends = await friendshipAPI.getFriends()

      for (const friend of friends) {
        if (cancelled) return

        const messages = await messagingAPI.getConversation(
          friend.id
        )

        if (cancelled) return

        const history = messages.map(formatPersonalMessage)

        setConversations((previous) => ({
          ...previous,
          [friend.username]: mergePersonalMessages(
            previous[friend.username] || [],
            history
          ),
        }))
      }

      if (!cancelled) {
        await refreshUnreadCount()
      }
    } catch {
      if (!cancelled) {
        setFriendshipError('Unable to recover missed messages.')
      }
    }
  }

  recoverMessages()

  return () => {
    cancelled = true
  }
}, [connectionVersion, refreshUnreadCount])

// Recover missed group messages after WebSocket reconnection
useEffect(() => {
  if (connectionVersion === 0) return

  let cancelled = false

  async function recoverGroupMessages() {
    try {
      const currentGroups = await groupAPI.getGroups()

      for (const group of currentGroups) {
        if (cancelled) return

        const messages = await groupAPI.getMessages(group.id)

        if (cancelled) return

        const history = messages.map(formatGroupMessage)

        setGroupConversations((previous) => ({
          ...previous,
          [group.id]: mergeGroupMessages(
            previous[group.id] || [],
            history
          ),
        }))
      }
    } catch {
      if (!cancelled) {
        setFriendshipError(
          'Unable to recover missed group messages.'
        )
      }
    }
  }

  recoverGroupMessages()

  return () => {
    cancelled = true
  }
}, [connectionVersion])

// Load real conversation history from Django
async function handleLoadConversation(targetUsername) {
  const friend = approvedFriends.find(
    (user) => user.username === targetUsername
  )

  if (!friend) return

  try {
    const messages = await messagingAPI.getConversation(
      friend.id
    )

    const history = messages.map(formatPersonalMessage)

    setConversations((previous) => ({
      ...previous,
      [targetUsername]: mergePersonalMessages(
        previous[targetUsername] || [],
        history
      ),
    }))

  } catch (error) {
    setFriendshipError(getFriendshipError(error))
  }
}

// Send actual messages through Django
async function handleSendMessage(targetUsername, messageText) {
  const cleanMessage = messageText.trim()

  const friend = approvedFriends.find(
    (user) => user.username === targetUsername
  )

  if (
    !friend ||
    !cleanMessage ||
    cleanMessage.length > 2000 ||
    requestStatuses[targetUsername] !== 'accepted'
  ) {
    return false
  }

  setFriendshipError('')

  try {
    const item = await messagingAPI.sendMessage(
      friend.id,
      cleanMessage
    )

    const newMessage = {
      id: item.id,
      text: item.content,
      sender: item.sender.username,
      receiver: item.receiver.username,
      isRead: item.is_read,
      isDelivered: item.is_delivered === true || item.is_read === true,
      createdAt: item.created_at,
      time: new Date(item.created_at).toLocaleTimeString([], {
        hour: '2-digit',
        minute: '2-digit',
      }),
    }

    setConversations((previous) => {
      const history = previous[targetUsername] || []

      if (history.some((message) => message.id === item.id)) {
        return previous
      }

      return {
        ...previous,
        [targetUsername]: [...history, newMessage],
      }
    })

    return true
  } catch (error) {
    setFriendshipError(getFriendshipError(error))
    return false
  }
}

// Convert backend group data into frontend format
function formatGroup(group) {
  return {
    id: group.id,
    name: group.name,
    createdBy: group.created_by.username,
    createdById: group.created_by.id,
    members: group.members.map((member) => member.username),
    memberDetails: group.members.map((member) => ({
      id: member.id,
      username: member.username,
      displayName: member.display_name || member.username,
    })),
    createdAt: group.created_at,
  }
}

// Load actual groups from Django
useEffect(() => {
  let cancelled = false

  async function loadGroups() {
    try {
      const data = await groupAPI.getGroups()

      if (!cancelled) {
        setGroups(data.map(formatGroup))
      }
    } catch {
      if (!cancelled) {
        setFriendshipError('Unable to load groups.')
      }
    }
  }

  loadGroups()

  return () => {
    cancelled = true
  }
}, [activePage])

// Create an actual group through Django
async function handleCreateGroup(groupName, selectedMembers) {
  const cleanName = groupName.trim()

  if (cleanName.length < 3 || cleanName.length > 50) {
    return false
  }

  const memberIds = approvedFriends
    .filter((friend) =>
      selectedMembers.includes(friend.username)
    )
    .map((friend) => friend.id)

  if (memberIds.length === 0) {
    return false
  }

  setFriendshipError('')

  try {
    const data = await groupAPI.createGroup(
      cleanName,
      memberIds
    )

    const newGroup = formatGroup(data)

    setGroups((previous) => [
      newGroup,
      ...previous.filter((group) => group.id !== newGroup.id),
    ])

    return true
  } catch (error) {
    setFriendshipError(getFriendshipError(error))
    return false
  }
}

// Load actual group conversation history
async function handleLoadGroupConversation(groupId) {
  const group = groups.find(
    (item) => item.id === groupId
  )

  if (!group || !group.members.includes(username)) {
    return
  }

  setFriendshipError('')

  try {
    const messages = await groupAPI.getMessages(groupId)

    const history = messages.map(formatGroupMessage)

    setGroupConversations((previous) => ({
      ...previous,
      [groupId]: mergeGroupMessages(
        previous[groupId] || [],
        history
      ),
    }))
  } catch (error) {
    setFriendshipError(getFriendshipError(error))
  }
}

// Add an approved friend to a group
async function handleAddGroupMember(groupId, memberId) {
  const group = groups.find(
    (item) => item.id === groupId
  )

  if (!group || group.createdBy !== username) {
    return false
  }

  setFriendshipError('')

  try {
    const data = await groupAPI.addMember(groupId, memberId)

    setGroups((previous) =>
      previous.map((item) =>
        item.id === groupId ? formatGroup(data) : item
      )
    )

    return true
  } catch (error) {
    setFriendshipError(getFriendshipError(error))
    return false
  }
}

// Remove a member from a group
async function handleRemoveGroupMember(groupId, memberId) {
  const group = groups.find(
    (item) => item.id === groupId
  )

  if (
    !group ||
    group.createdBy !== username ||
    memberId === group.createdById
  ) {
    return false
  }

  setFriendshipError('')

  try {
    await groupAPI.removeMember(groupId, memberId)

    setGroups((previous) =>
      previous.map((item) => {
        if (item.id !== groupId) return item

        const memberDetails = item.memberDetails.filter(
          (member) => member.id !== memberId
        )

        return {
          ...item,
          memberDetails,
          members: memberDetails.map(
            (member) => member.username
          ),
        }
      })
    )

    return true
  } catch (error) {
    setFriendshipError(getFriendshipError(error))
    return false
  }
}

// Send actual group messages through Django
async function handleSendGroupMessage(groupId, messageText) {
  const cleanMessage = messageText.trim()

  if (!cleanMessage || cleanMessage.length > 2000) {
    return false
  }

  const targetGroup = groups.find(
    (group) => group.id === groupId
  )

  if (
    !targetGroup ||
    !targetGroup.members.includes(username)
  ) {
    return false
  }

  setFriendshipError('')

  try {
    const item = await groupAPI.sendMessage(
      groupId,
      cleanMessage
    )

    const newMessage = formatGroupMessage(item)

setGroupConversations((previous) => ({
  ...previous,
  [groupId]: mergeGroupMessages(
    previous[groupId] || [],
    [newMessage]
  ),
}))

    return true
  } catch (error) {
    setFriendshipError(getFriendshipError(error))
    return false
  }
}

  return (
    <main className="dashboard">

      {/* SIDEBAR */}

      <aside className={`sidebar ${mobileMenu ? 'sidebar-open' : ''}`}>

        <div className="sidebar-brand">
          <Brand />

          <button
            className="mobile-close"
            onClick={() => setMobileMenu(false)}
            aria-label="Close menu"
          >
            <Icon name="close" />
          </button>
        </div>

        <div className="sidebar-caption">WORKSPACE</div>

        <nav className="sidebar-navigation">
          {navigation
            .filter((item) => isAdmin || item.label !== 'Admin approvals')
            .map((item) => (
            <button
              key={item.label}
              className={`nav-item ${
                activePage === item.label ? 'nav-active' : ''
              }`}
              onClick={() => {
                setActivePage(item.label)
                setMobileMenu(false)
              }}
            >
              <Icon name={item.icon} size={19} />
              <span>{item.label}</span>

              {item.label === 'Admin approvals' && (
                <span className="nav-indicator" />
              )}
            </button>
          ))}
        </nav>

        <div className="sidebar-bottom">

          <button
            className="nav-item"
            onClick={() => setActivePage('Settings')}
          >
            <Icon name="settings" size={19} />
            <span>Settings</span>
          </button>

          <div className="sidebar-profile">

            <div className="avatar">
              {username.charAt(0).toUpperCase()}
            </div>

            <div className="profile-info">
              <strong>{username}</strong>
              <span>
                {socketStatus === 'connected'
                  ? 'Online'
                  : socketStatus === 'connecting'
                    ? 'Connecting...'
                    : 'Disconnected'}
              </span>
            </div>

            <span
              className="online-dot"
              style={{
                backgroundColor:
                  socketStatus === 'connected'
                    ? '#22c55e'
                    : socketStatus === 'connecting'
                      ? '#f59e0b'
                      : '#64748b',
                boxShadow:
                  socketStatus === 'connected'
                    ? undefined
                    : 'none',
              }}
            />

          </div>

        </div>

      </aside>

      {/* MOBILE SIDEBAR OVERLAY */}

      {mobileMenu && (
        <button
          className="sidebar-overlay"
          onClick={() => setMobileMenu(false)}
          aria-label="Close navigation"
        />
      )}

      {/* MAIN DASHBOARD AREA */}

      <section className="dashboard-main">

        <header className="dashboard-header">

          <div className="header-left">

            <button
              className="mobile-menu-button"
              onClick={() => setMobileMenu(true)}
              aria-label="Open navigation"
            >
              <Icon name="menu" size={23} />
            </button>

            <div>
              <span className="header-eyebrow">
                YOUR PERSONAL SPACE
              </span>

              <h2>{activePage}</h2>
            </div>

          </div>

          <div className="header-actions">

            <button
              className="icon-button"
              aria-label={`Notifications: ${unreadCount} unread messages`}
            >
              <Icon name="bell" />
              {unreadCount > 0 && (
                <span
                  className="notification-dot"
                  title={`${unreadCount} unread messages`}
                />
              )}
            </button>

            <div className="header-avatar">
              {username.charAt(0).toUpperCase()}
            </div>

          </div>

        </header>

        <div className="dashboard-content">

          {friendshipError && (
            <p role="alert" style={{ color: '#f87171', marginBottom: '16px' }}>
              {friendshipError}
            </p>
          )}

          {friendshipBusy && (
            <p role="status" style={{ color: '#5eead4', marginBottom: '16px' }}>
              Processing request...
            </p>
          )}

          {/* FIND PEOPLE PAGE */}

          {activePage === 'Find people' ? (

            <section className="find-people-page">

              <div className="find-people-heading">

                <span className="section-label">
                  DISCOVER NEW CONNECTIONS
                </span>

                <h1>
                  Find your people
                  <span className="cyan-dot">.</span>
                </h1>

                <p>
                  Search for people using their unique usernames
                  and start building new connections.
                </p>

              </div>

              {/* USERNAME SEARCH */}

              <div className="find-people-search">

                <Icon name="search" size={21} />

                <input
                  type="search"
                  placeholder="Search by username..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  aria-label="Search users by username"
                />

                {searchQuery && (
                  <button
                    type="button"
                    className="find-people-clear"
                    onClick={() => setSearchQuery('')}
                  >
                    Clear
                  </button>
                )}

              </div>

              {/* SEARCH RESULTS */}

              {searchQuery.trim() ? (

                <>

                  <div className="find-people-results-header">

                    <h2>Search results</h2>

                    <span>
                      {filteredUsers.length}{' '}
                      {filteredUsers.length === 1 ? 'user' : 'users'}
                    </span>

                  </div>

                  {filteredUsers.length > 0 ? (

                    <div className="user-results-grid">

                      {filteredUsers.map((user) => (
                        <UserCard
                          key={user.username}
                          displayName={user.displayName}
                          username={user.username}
                          isOnline={user.isOnline}
                          requestStatus={
                            requestStatuses[user.username] || 'none'
                          }
                          onAddFriend={handleAddFriend}
                        />
                      ))}

                    </div>

                  ) : (

                    <div className="find-people-empty">

                      <Icon name="search" size={30} />

                      <h3>{searchError || 'No users found'}</h3>

                      <p>
                        We couldn't find a matching username.
                        Try searching for another user.
                      </p>

                    </div>

                  )}

                </>

              ) : (

                <div className="find-people-empty">

                  <Icon name="users" size={30} />

                  <h3>Discover new connections</h3>

                  <p>
                    Search using a username to find people
                    and start building new connections.
                  </p>

                </div>

              )}

            </section>

          ) : activePage === 'Friends' ? (

            /* FRIENDS PAGE */

            <section className="find-people-page">

              <div className="find-people-heading">

                <span className="section-label">
                  YOUR CONNECTIONS
                </span>

                <h1>
                  Friends
                  <span className="cyan-dot">.</span>
                </h1>

                <p>
                  View the friend requests you have sent.
                  Your connections start here.
                </p>

              </div>

              {/* APPROVED FRIENDS SECTION */}

              <div className="find-people-results-header">

                <h2>Approved friends</h2>

                <span>
                  {approvedFriends.length}{' '}
                  {approvedFriends.length === 1
                    ? 'connection'
                    : 'connections'}
                </span>

              </div>

              {approvedFriends.length > 0 ? (

                <div className="user-results-grid">

                  {approvedFriends.map((user) => (
                    <UserCard
                      key={user.username}
                      displayName={user.displayName}
                      username={user.username}
                      isOnline={user.isOnline}
                      requestStatus="accepted"
                    />
                  ))}

                </div>

              ) : (

                <div className="find-people-empty">

                  <Icon name="users" size={30} />

                  <h3>No approved friends yet</h3>

                  <p>
                    Your connections will appear here once
                    the administrator approves your friend requests.
                  </p>

                </div>

              )}

              {/* SENT REQUESTS SECTION */}

              <div className="find-people-results-header">

                <h2>Sent requests</h2>

                <span>
                  {sentRequests.length}{' '}
                  {sentRequests.length === 1
                    ? 'request'
                    : 'requests'}
                </span>

              </div>

              {sentRequests.length > 0 ? (

                <div className="user-results-grid">

                  {sentRequests.map((user) => (
                    <UserCard
                      key={user.username}
                      displayName={user.displayName}
                      username={user.username}
                      isOnline={user.isOnline}
                      requestStatus="pending"
                    />
                  ))}

                </div>

              ) : (

                <div className="find-people-empty">

                  <Icon name="users" size={30} />

                  <h3>No sent requests yet</h3>

                  <p>
                    You haven't sent any friend requests.
                    Visit Find People to discover new connections.
                  </p>

                  <button
                    className="text-button"
                    onClick={() => setActivePage('Find people')}
                  >
                    Find people
                    <Icon name="arrow" size={16} />
                  </button>

                </div>

              )}

            </section>

          ) : activePage === 'Settings' ? (

            <SettingsPage
              username={username}
              isAdmin={isAdmin}
              onLogout={onLogout}
            />

          ) : activePage === 'Groups' ? (

  selectedGroup ? (

    <GroupChatPage
      key={selectedGroup.id}
      group={selectedGroup}
      username={username}
      messages={
        groupConversations[selectedGroup.id] || []
      }
      approvedFriends={approvedFriends}
      onAddMember={handleAddGroupMember}
      onRemoveMember={handleRemoveGroupMember}
      onSendMessage={handleSendGroupMessage}
      onBack={() => setSelectedGroupId(null)}
    />

  ) : (

    <GroupsPage
      approvedFriends={approvedFriends}
      groups={groups}
      onCreateGroup={handleCreateGroup}
      onOpenGroup={(groupId) => {
        setSelectedGroupId(groupId)
        handleLoadGroupConversation(groupId)
      }}
    />

  )

) : activePage === 'Messages' ? (

            <MessagesPage
              username={username}
              approvedFriends={approvedFriends}
              conversations={conversations}
              selectedUsername={selectedUsername}
              setSelectedUsername={setSelectedUsername}
              onSendMessage={handleSendMessage}
              onLoadConversation={handleLoadConversation}
              onTyping={sendTyping}
              typingUserIds={Object.values(typingBySource)}
              receiptById={receiptById}
            />

          ) : activePage === 'Admin approvals' && isAdmin ? (

            /* ADMIN APPROVALS PAGE */

            <AdminApprovalsPage
              pendingRequests={pendingApprovals}
              onApprove={handleApproveRequest}
              onReject={handleRejectRequest}
            />

          ) : (

            /* EXISTING OVERVIEW CONTENT */

            <>

              <section className="dashboard-greeting">

                <div>

                  <span className="section-label">
                    YOUR UNIVERSE, YOUR RULES
                  </span>

                  <h1>
                    Hello, {username}
                    <span className="cyan-dot">.</span>
                  </h1>

                  <p>
                    Every connection begins with a conversation.
                    <br />
                    What would you like to explore today?
                  </p>

                </div>

                <div className="greeting-decoration">
                  <Icon name="infinity" size={76} />
                </div>

              </section>

              {/* DASHBOARD STATISTICS */}

              <section className="dashboard-stats">

                <div className="stat-card">

                  <span className="stat-icon">
                    <Icon name="users" />
                  </span>

                  <span className="stat-label">
                    YOUR FRIENDS
                  </span>

                  <strong>
                    {String(approvedFriends.length).padStart(2, '0')}
                  </strong>

                  <span className="stat-description">
                    Connections
                  </span>

                </div>

                <div className="stat-card">

                  <span className="stat-icon">
                    <Icon name="message" />
                  </span>

                  <span className="stat-label">
                    CONVERSATIONS
                  </span>

                  <strong>
                    {String(
                      Object.values(conversations).filter(
                        (messages) => messages.length > 0
                      ).length
                    ).padStart(2, '0')}
                  </strong>

                  <span className="stat-description">
                    Active chats
                  </span>

                </div>

                <div className="stat-card">

                  <span className="stat-icon">
                    <Icon name="bell" />
                  </span>

                  <span className="stat-label">
                    PENDING REQUESTS
                  </span>

                  <strong>
                    {String(sentRequests.length).padStart(2, '0')}
                  </strong>

                  <span className="stat-description">
                    Awaiting approval
                  </span>

                </div>

              </section>

              {/* QUICK ACTIONS */}

              <section className="dashboard-section">

                <div className="section-heading">

                  <div>

                    <span className="section-label">
                      GET STARTED
                    </span>

                    <h2>Explore your world</h2>

                  </div>

                </div>

                <div className="quick-actions">

                  <button
                    className="action-card"
                    onClick={() => setActivePage('Find people')}
                  >

                    <span className="action-icon">
                      <Icon name="search" size={24} />
                    </span>

                    <strong>Find people</strong>

                    <span>Discover users by username.</span>

                    <Icon name="arrow" size={19} />

                  </button>

                  <button
                    className="action-card"
                    onClick={() => setActivePage('Messages')}
                  >

                    <span className="action-icon">
                      <Icon name="message" size={24} />
                    </span>

                    <strong>Start chatting</strong>

                    <span>Make your first conversation.</span>

                    <Icon name="arrow" size={19} />

                  </button>

                  <button
                    className="action-card"
                    onClick={() => setActivePage('Groups')}
                  >

                    <span className="action-icon">
                      <Icon name="users" size={24} />
                    </span>

                    <strong>Explore groups</strong>

                    <span>Connect with more people.</span>

                    <Icon name="arrow" size={19} />

                  </button>

                </div>

              </section>

              {/* DASHBOARD BOTTOM */}

              <section className="dashboard-bottom">

                <div className="empty-card">

                  <span className="empty-icon">
                    <Icon name="message" size={28} />
                  </span>

                  <h3>Your conversations start here.</h3>

                  <p>
                    Your chat space is ready. Find someone and start
                    building your connections.
                  </p>

                  <button
                    className="text-button"
                    onClick={() => setActivePage('Find people')}
                  >
                    Find your first connection
                    <Icon name="arrow" size={16} />
                  </button>

                </div>

                <div className="welcome-mini-card">

                  <Icon name="infinity" size={34} />

                  <span className="section-label">
                    WORLD OF INFINITY
                  </span>

                  <h3>
                    One universe.
                    <br />
                    Infinite possibilities.
                  </h3>

                  <p>Your space for meaningful connections.</p>

                </div>

              </section>

            </>

          )}

          {/* DASHBOARD FOOTER */}

          <footer className="dashboard-footer">

            <span>© 2026 WORLD OF INFINITY</span>

            <span>MADE FOR CONNECTIONS</span>

          </footer>

        </div>

      </section>

    </main>
  )
}

export default DashboardPage