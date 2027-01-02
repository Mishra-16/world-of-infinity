import accountArt from '../assets/wall-walnut.webp'
import profileArt from '../assets/wall-silk.webp'
import settingsArt from '../assets/wall-obsidian.webp'
import overviewArt from '../assets/amber-overview.webp'
import friendsArt from '../assets/amber-friends.webp'
import adminArt from '../assets/amber-admin.webp'
import LensField from '../components/LensField'
import { readLocation, rememberLocation } from '../services/dashboardLocation'
import { clearConversation, applyClearedHistory } from '../services/clearConversation'
import { useState, useEffect, useRef, useCallback, useMemo, useEffectEvent } from 'react'
import infinityLogo from '../assets/infinity-logo.png'
import './DashboardPage.css'
import '../components/WalnutGlass.css'
import '../components/CrystalDrop.css'

import Icon from '../components/Icon'
import UserCard from '../components/UserCard'

import AdminApprovalsPage from './AdminApprovalsPage'
import MessagesPage from './MessagesPage'
import AvatarContent from '../components/AvatarContent'
import GroupsPage from './GroupsPage'
import GroupChatPage from './GroupChatPage'
import SettingsPage from './SettingsPage'
import ProfilePage from './ProfilePage'
import AccountPage from './AccountPage'
import OverviewPage from './OverviewPage'
import FriendsPage from './FriendsPage'
import {
  MessageNotificationHost,
} from '../components/MessageNotifications'

import {
  notifyIncomingMessage,
} from '../services/messageNotifications'

function getProfilePictureUrl(value) {
  if (typeof value !== 'string' || !value.trim()) {
    return ''
  }

  try {
    const apiUrl = new URL(
      import.meta.env.VITE_API_BASE_URL || window.location.origin,
      window.location.origin
    )

    const imageUrl = new URL(value, apiUrl.origin)

    return ['http:', 'https:'].includes(imageUrl.protocol)
      ? imageUrl.href
      : ''
  } catch {
    return ''
  }
}

import {
  friendshipAPI,
  messageAttachmentAPI,
  messagingAPI,
  groupAPI,
  messageActionAPI,
} from '../services/api'

import { connectChatSocket } from '../services/websocket'
import { getSession } from '../services/session'
import { loadChatMedia, recentMediaCandidates, readChatMedia, retainChatMediaURL } from '../services/chatMediaCache'

function formatPersonalMessage(item) {

  return {

    id: item.id,
    text: item.content,
    attachment: item.attachment,
    forwarded: item.is_forwarded, album: item.album_id,
    mediaLabel: ({
      image: 'Photo',
      audio: 'Voice message',
      video: 'Video'
    })[item.attachment?.kind],

    editedAt: item.edited_at,
    deletedAt: item.deleted_for_everyone_at,
    hidden: item.hidden_for_me === true,
    version: item.action_version ?? 0,
    reactions: item.reactions || [],

    senderId: item.sender.id,
    receiverId: item.receiver.id,
    sender: item.sender.username,
    receiver: item.receiver.username,

    isRead: item.is_read,

    isDelivered:
      item.is_delivered === true ||
      item.is_read === true,

    createdAt: item.created_at,

    time: new Date(item.created_at).toLocaleTimeString([], {
      hour: '2-digit',
      minute: '2-digit',
    }),

  }
}

function mergePersonalMessages(existing, incoming) {
  const messages = new Map()

  for (const message of [...existing, ...incoming]) {
    const previous = messages.get(message.id)

    messages.set(message.id, {
      ...message,

      isRead: Boolean(
        previous?.isRead || message.isRead
      ),

      isDelivered: Boolean(
        previous?.isDelivered ||
        message.isDelivered ||
        previous?.isRead ||
        message.isRead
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
    senderId: item.sender.id,
    sender: item.sender.username,

    text: item.content,
    attachment: item.attachment,
    forwarded: item.is_forwarded, album: item.album_id,
    mediaLabel: ({
      image: 'Photo',
      audio: 'Voice message',
      video: 'Video'
    })[item.attachment?.kind],

    editedAt: item.edited_at,
    deletedAt: item.deleted_for_everyone_at,
    hidden: item.hidden_for_me === true,
    version: item.action_version ?? 0,
    reactions: item.reactions || [],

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

    const previous = messages.get(message.id)

    if (!previous || previous.version <= message.version) {

      messages.set(message.id, message)
    }
  }

  return [...messages.values()].sort(
    (a, b) =>
      new Date(a.createdAt) - new Date(b.createdAt) ||
      a.id - b.id
  )
}

const navigation = [
  { page: 'Overview', label: 'Overview', icon: 'home' },
  { page: 'Messages', label: 'Chats', icon: 'message' },
  { page: 'Friends', label: 'Friends', icon: 'users' },
  { page: 'Groups', label: 'Groups', icon: 'users' },
]

function DashboardPage({
  currentUser,
  username,
  isAdmin = false,
  onLogout,
  onProfileUpdated,
}) {
  useEffect(() => {
    const root = document.documentElement
    const viewport = window.visualViewport
    const mobile = window.matchMedia('(max-width: 1024px), (pointer: coarse)')
    let frame = 0
    let trackUntil = 0
    let panel = null
    let lastHeight = ''
    let lastTop = ''
    let keyboardOpen = false
    let stepped = false

    function reset() {
      lastHeight = ''
      lastTop = ''
      root.style.removeProperty('--woi-viewport-height')
      root.style.removeProperty('--woi-viewport-top')
      root.removeAttribute('data-woi-keyboard')
      root.removeAttribute('data-woi-tracking')
      keyboardOpen = false
      stepped = false
    }

    function sync() {
      if (!mobile.matches || (viewport && Math.abs(viewport.scale - 1) > .02)) {
        reset()
        return
      }
      const field = document.activeElement
      const focused = field?.matches(
        '.woi-message-textarea, .woi-message-action-menu :is(input[type="search"],textarea), .woi-emoji-search input, .lensCard :is(input,textarea)'
      )
      const tracking = performance.now() < trackUntil
      if (focused) panel = field.closest('.woi-chat-window') || panel

      // WebKit can pan the document and overflow:hidden ancestors during focus.
      // The history is a sibling of the composer. Never reset its scroll position.
      if ((focused || tracking || !field?.matches('input,textarea,[contenteditable]'))
          && window.scrollY !== 0) {
        window.scrollTo({ left: 0, top: 0, behavior: 'instant' })
      }
      if (panel?.isConnected && (focused || tracking)) {
        for (let node = panel; node && node !== root; node = node.parentElement) {
          if (node.scrollTop && getComputedStyle(node).overflowY === 'hidden') {
            node.scrollTop = 0
          }
        }
      } else if (!focused && !tracking) {
        panel = null
      }

      const height = Math.round(viewport?.height || window.innerHeight)
      if (height < 1) return
      const inset = Math.max(0, Math.max(root.clientHeight, window.innerHeight) - height)
      // Some browsers stream intermediate heights. Others report just the
      // final size. Follow the stream directly and ease only a one-step change.
      const change = lastHeight === '' ? 0 : lastHeight - height
      const keyboard = Boolean(focused && (inset > (keyboardOpen ? 12 : 48) ||
        (height < 480 && inset > 12)))
      if (keyboard && !keyboardOpen) stepped = change >= 96
      if (keyboard && keyboardOpen && Math.abs(change) >= 4) stepped = false
      if (keyboard !== keyboardOpen) {
        root.toggleAttribute('data-woi-keyboard', keyboard)
        keyboardOpen = keyboard
      }
      root.toggleAttribute('data-woi-tracking', keyboard && !stepped)
      const top = Math.min(inset, Math.max(0, Math.round(viewport?.offsetTop || 0)))
      if (height !== lastHeight) {
        root.style.setProperty('--woi-viewport-height', height + 'px')
        lastHeight = height
      }
      if (top !== lastTop) {
        root.style.setProperty('--woi-viewport-top', top + 'px')
        lastTop = top
      }
    }

    function tick() {
      frame = 0
      sync()
      if (performance.now() < trackUntil) schedule()
    }

    function schedule() {
      if (!frame) frame = requestAnimationFrame(tick)
    }

    function settleViewport(event) {
      const composer = event.target?.matches?.('.woi-message-textarea')
      if (mobile.matches && (composer || panel?.isConnected)) {
        trackUntil = performance.now() + 650
        // Batch resize and pan events into one layout update per frame.
        if (composer) sync()
      }
      schedule()
    }

    const events = ['resize', 'orientationchange', 'pageshow', 'focusin', 'focusout']
    sync()
    events.forEach(type => window.addEventListener(type, settleViewport))
    viewport?.addEventListener('resize', settleViewport)
    viewport?.addEventListener('scroll', schedule)
    window.addEventListener('scroll', schedule)
    return () => {
      cancelAnimationFrame(frame)
      events.forEach(type => window.removeEventListener(type, settleViewport))
      viewport?.removeEventListener('resize', settleViewport)
      viewport?.removeEventListener('scroll', schedule)
      window.removeEventListener('scroll', schedule)
      reset()
    }
  }, [])

  const userId = currentUser.id

  // Warm only the permitted wallpapers, without inserting image overlays.
  useEffect(() => {
    const files = [overviewArt, friendsArt, accountArt, profileArt, settingsArt]
    if (isAdmin) files.push(adminArt)
    const images = files.map(url => {
      const image = new Image()
      image.fetchPriority = 'low'
      image.src = url
      image.decode?.().catch(() => {})
      return image
    })
    return () => { images.length = 0 }
  }, [isAdmin])

  const [initialLocation] = useState(() => readLocation(userId, isAdmin))
  const [activePage, setActivePage] = useState(initialLocation.page)
  const [searchQuery, setSearchQuery] = useState('')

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

  const [conversations, setConversations] = useState({})
  const [receiptById, setReceiptById] = useState({})
  const [typingBySource, setTypingBySource] = useState({})

  const socketRef = useRef(null)
  const deliveryAttempts = useRef(new Map())
  const readRequests = useRef(new Set())

  const sendTyping = useCallback((receiverId, isTyping, group = false) => {
    return socketRef.current?.send({
      type: 'typing',
      [group ? 'group_id' : 'receiver_id']: receiverId,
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
        setFriendshipError(
          'Unable to synchronize unread messages.'
        )
      }
    }
  }, [])

  const [pinCache, setPinCache] = useState({})
  const [selectedFriendId, setSelectedFriendId] = useState(initialLocation.friend)

  const [isTabVisible, setIsTabVisible] = useState(
    () => document.visibilityState === 'visible'
  )

  const [groups, setGroups] = useState([])
  const [selectedGroupId, setSelectedGroupId] = useState(initialLocation.group)
  useEffect(() => {
    if (activePage !== 'Groups' || selectedGroupId != null) {
      if (history.state?.groupView) history.replaceState({ ...history.state, groupView: null }, '')
    }
    if (activePage !== 'Your Profile' && history.state?.profileDraft) {
      history.replaceState({...history.state, profileDraft:null}, '')
    }
    rememberLocation(userId, activePage, selectedFriendId, selectedGroupId)
  }, [userId, activePage, selectedFriendId, selectedGroupId])
  const [groupConversations, setGroupConversations] = useState({})

  // Warm recent media as soon as authorized conversation histories arrive.
  // Receipt, presence and typing updates must not restart identical work.
  const recentMediaKey = useMemo(() => JSON.stringify(recentMediaCandidates(
    conversations, groupConversations,
    activePage === 'Messages' ? 'personal' : activePage === 'Groups' ? 'group' : null,
    activePage === 'Messages' ? selectedFriendId : selectedGroupId
  )), [conversations, groupConversations, activePage, selectedFriendId, selectedGroupId])

  useEffect(() => {
    if (!isTabVisible || userId == null) return
    const connection = navigator.connection
    if (connection?.saveData || ['slow-2g', '2g'].includes(connection?.effectiveType)) return
    const candidates = JSON.parse(recentMediaKey)
    if (!candidates.length) return

    const controller = new AbortController()
    let next = 0

    async function warm() {
      while (!controller.signal.aborted && next < candidates.length) {
        if (getSession()?.user?.id !== userId) return
        const { chat, id, type } = candidates[next++]
        if (readChatMedia(userId, chat, id, type)) continue
        try {
          const blob = await loadChatMedia(userId, chat, id, type,
            controller.signal, messageAttachmentAPI.get)
          if (!controller.signal.aborted && type === 'image' && typeof Image !== 'undefined') {
            const resource = retainChatMediaURL(blob)
            try {
              const image = new Image()
              image.src = resource.url
              await image.decode?.()
            } finally {
              resource.release()
            }
          }
        } catch {
          // Prefetch must never interrupt chat; the visible media can retry.
        }
      }
    }

    const timer = setTimeout(() => {
      void warm()
      void warm()
    }, 0)
    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [userId, recentMediaKey, isTabVisible])


  const previewJob = useRef(null)
  useEffect(() => () => previewJob.current?.abort(), [userId, activePage])

  function warmRow(kind, id) {
    if (navigator.connection?.saveData || ['slow-2g','2g'].includes(navigator.connection?.effectiveType)) return
    const rows = (kind === 'group' ? groupConversations : conversations)[id]
    if (!rows?.length) return
    previewJob.current?.abort()
    const job = new AbortController()
    previewJob.current = job
    const batch = { [id]: rows }
    const files = recentMediaCandidates(kind === 'personal' ? batch : {}, kind === 'group' ? batch : {}, kind, id)
    for (const file of files.slice(0, 2)) {
      if (readChatMedia(userId, kind, file.id, file.type)) continue
      void loadChatMedia(userId, kind, file.id, file.type, job.signal, messageAttachmentAPI.get)
        .catch(() => {}) // Opening the chat provides the normal retry UI.
    }
  }

  function navigateToPage(page) {
  if (page === 'Groups') {
    setSelectedGroupId(null)
  }

  setActivePage(page)
}

  // Group membership now uses permanent IDs
  const selectedGroup = groups.find(
    (group) =>
      group.id === selectedGroupId &&
      group.members.includes(userId)
  )

  const lookup = searchQuery.trim().replace(/^@+/, '').trim()
  const waiting = Boolean(lookup) && searchResult.query !== lookup
  const filteredUsers =
    searchResult.query === lookup
      ? searchResult.users.map((user) => ({
          ...user,
          isOnline:
            socketStatus === 'connected'
              ? presenceByUser[user.id] ?? null
              : null,
        }))
      : []

  const searchError =
    searchResult.query === lookup
      ? searchResult.error
      : ''

  // Search registered users
  useEffect(() => {
    const query = lookup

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
              avatarUrl: getProfilePictureUrl(user.profile_picture),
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
    }, 120)

    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [lookup, activePage])

  function normalizeUser(user) {
  return {
    id: user.id,
    username: user.username,
    displayName: user.display_name || user.username,
    avatarUrl: getProfilePictureUrl(user.profile_picture),
    isOnline:
      socketStatus === 'connected'
        ? presenceByUser[user.id] ?? null
        : null,
  }
}

  const [friendsReady, setFriendsReady] = useState(false)
  const [groupsReady, setGroupsReady] = useState(false)
  const [historyReady, setHistoryReady] = useState(false)

  // Load friendships
  useEffect(() => {
    let cancelled = false

    async function loadFriendships() {
      try {
        const [requests, friends, approvals] = await Promise.all([
          friendshipAPI.getRequests(),
          friendshipAPI.getFriends().then(list => {
            if (!cancelled && Array.isArray(list)) {
              setFriendshipData(old => ({...old, friends:list}))
              setFriendsReady(true)
            }
            return list
          }),

          isAdmin
            ? friendshipAPI.getPendingApprovals()
            : Promise.resolve([]),
        ])

        if (![requests, friends, approvals].every(Array.isArray)) {
          throw new Error('Invalid friendship response')
        }
        if (!cancelled) {
          setFriendsReady(true)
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

  const approvedFriends =
    friendshipData.friends.map(normalizeUser)

  // Warm a bounded set of portraits before opening a conversation.
  const portraits = JSON.stringify([...new Set([
    ...approvedFriends.map(friend => friend.avatarUrl),
    ...groups.flatMap(group => group.memberDetails.map(member => member.avatarUrl)),
  ].filter(Boolean))].slice(0, 20))
  useEffect(() => {
    if (navigator.connection?.saveData) return
    for (const url of JSON.parse(portraits)) {
      const image = new Image()
      image.fetchPriority = 'auto'
      image.src = url
    }
  }, [portraits])

  const sentRequests = friendshipData.requests
    .filter(
      (request) =>
        request.sender.id === userId &&
        request.status === 'pending'
    )
    .map((request) => normalizeUser(request.receiver))

  const requestStatuses = {}

  friendshipData.requests.forEach((request) => {
    if (request.status !== 'pending') return

    const otherUser =
      request.sender.id === userId
        ? request.receiver
        : request.sender

    requestStatuses[otherUser.id] = 'pending'
  })

  approvedFriends.forEach((user) => {
    requestStatuses[user.id] = 'accepted'
  })

  const pendingApprovals = friendshipData.approvals.map(
    (request) => ({
      id: request.id,
      sender: request.sender.username,
      receiver: request.receiver.username,
    })
  )

  function getFriendshipError(error) {
    const detail = error.data?.detail

    if (Array.isArray(detail)) {
      return detail.join(' ')
    }

    return typeof detail === 'string'
      ? detail
      : error.message || 'Something went wrong.'
  }

  // Send friend request
  async function handleAddFriend(targetUserId) {
    if (friendshipBusy) return

    const targetUser = filteredUsers.find(
      (user) => user.id === targetUserId
    )

    if (!targetUser || targetUserId === userId) return

    if (
      requestStatuses[targetUserId] === 'pending' ||
      requestStatuses[targetUserId] === 'accepted'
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

  // Owner request approvals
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

  function handleApproveRequest(requestId) {
    return handleReviewRequest(requestId, 'accepted')
  }

  function handleRejectRequest(requestId) {
    return handleReviewRequest(requestId, 'rejected')
  }

  // Browser visibility tracking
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

  // Real-time WebSocket communication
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
  setFriendshipVersion((previous) => previous + 1)
  refreshUnreadCount()
  return
}

if (event.type === 'friendship_update') {
  setFriendshipVersion((previous) => previous + 1)
  return
}

        if (event.type === 'typing_update') {
          if (
            !Number.isInteger(event.user_id) ||
            typeof event.source !== 'string'
          ) return

          const key = `${event.group_id || 0}:${event.user_id}:${event.source}`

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
            [key]: {group: event.group_id, id: event.user_id},
          }))

          typingTimers.set(
            key,
            setTimeout(removeTyping, 3000)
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
                event.is_delivered ||
                event.is_read
              ),

              isRead: Boolean(
                previous[id]?.isRead ||
                event.is_read
              ),
            },
          }))

          if (event.is_read === true) {
            clearTimeout(receiptTimer)

            receiptTimer = setTimeout(
              refreshUnreadCount,
              200
            )
          }

          return
        }

        if (event.type === 'presence_snapshot') {
          if (!Array.isArray(event.users)) return

          const snapshot = {}

          for (const user of event.users) {
            snapshot[user.user_id] = user.is_online ?? null
          }

          setPresenceByUser(snapshot)
          return
        }

        if (event.type === 'presence_update') {
          if (!event.user_id) return

          setPresenceByUser((previous) => ({
            ...previous,
            [event.user_id]: event.is_online ?? null,
          }))

          return
        }

        // Incoming group messages
        if (
          event.type === 'group_message' ||
          (
            event.type === 'message_action' &&
            event.kind === 'group'
          )
        ) {
          const item = event.message

          if (!item?.id || !item?.group || !item?.sender) {
            return
          }

          const message = formatGroupMessage(item)
          if (
            event.type === 'group_message' &&
            !message.hidden &&
            !message.deletedAt
          ) {

            notifyIncomingMessage(userId, 'group', item)
          }

          setGroupConversations((previous) => ({
            ...previous,

            [message.groupId]: mergeGroupMessages(
              previous[message.groupId] || [],
              [message]
            ),
          }))

          return
        }

        // Incoming personal messages
        if (
          event.type !== 'personal_message' &&
          !(
            event.type === 'message_action' &&
            event.kind === 'personal'
          )
        ) return

        const item = event.message

        if (!item?.sender || !item?.receiver) return

        if (
          item.sender.id !== userId &&
          item.receiver.id !== userId
        ) {
          return
        }

        const targetUserId =
          item.sender.id === userId
            ? item.receiver.id
            : item.sender.id

        const message = formatPersonalMessage(item)
        if (
          event.type === 'personal_message' &&
          !message.hidden &&
          !message.deletedAt
        ) {

          notifyIncomingMessage(userId, 'personal', item)
        }

        setConversations((previous) => ({
          ...previous,

          [targetUserId]: mergePersonalMessages(
            previous[targetUserId] || [],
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
  }, [userId, refreshUnreadCount])

  const inChat = (activePage === 'Messages' && selectedFriendId != null) ||
    (activePage === 'Groups' && selectedGroupId != null)
  useEffect(() => {
    function report() {
      socketRef.current?.send({ type: 'chat_activity', active: inChat && !document.hidden && document.hasFocus() })
    }
    report()
    document.addEventListener('visibilitychange', report)
    window.addEventListener('focus', report)
    window.addEventListener('blur', report)
    return () => {
      document.removeEventListener('visibilitychange', report)
      window.removeEventListener('focus', report)
      window.removeEventListener('blur', report)
    }
  }, [connectionVersion, inChat])

  // Synchronize unread messages
  useEffect(() => {
    const timer = setTimeout(() => {
      refreshUnreadCount()
    }, 0)

    return () => {
      clearTimeout(timer)
      unreadRequestVersion.current += 1
    }
  }, [activePage, refreshUnreadCount])

  // Message delivery acknowledgement
  useEffect(() => {
    if (socketStatus !== 'connected') return

    function acknowledgeDelivery() {
      const now = Date.now()
      let sent = 0

      for (const history of Object.values(conversations)) {
        for (const item of history) {
          if (
            item.receiverId !== userId ||
            item.hidden ||
            item.deletedAt
          ) continue

          if (
            item.isDelivered ||
            item.isRead ||
            receiptById[item.id]?.isDelivered ||
            receiptById[item.id]?.isRead
          ) {
            deliveryAttempts.current.delete(item.id)
            continue
          }

          const last = deliveryAttempts.current.get(item.id)

          if (
            last !== undefined &&
            now - last < 5000
          ) {
            continue
          }

          if (
            socketRef.current?.send({
              type: 'delivery_ack',
              message_id: item.id,
            })
          ) {
            deliveryAttempts.current.set(item.id, now)

            sent += 1

            if (sent >= 100) return
          }
        }
      }
    }

    acknowledgeDelivery()

    const timer = setInterval(
      acknowledgeDelivery,
      5000
    )

    return () => clearInterval(timer)
  }, [conversations, receiptById, socketStatus, userId])

  // Automatically mark messages as read
  useEffect(() => {
    if (
      activePage !== 'Messages' ||
      !selectedFriendId ||
      !isTabVisible
    ) return

    const friend = friendshipData.friends.find(
      (user) => user.id === selectedFriendId
    )

    if (!friend) return

    const ids = (conversations[selectedFriendId] || [])
      .filter(
        (item) =>
          item.senderId === selectedFriendId &&
          !item.hidden &&
          !item.deletedAt &&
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
        setFriendshipError(
          'Unable to synchronize read status.'
        )
      } finally {
        ids.forEach((id) => pending.delete(id))
      }
    }

    synchronizeReadStatus()
  }, [
    activePage,
    selectedFriendId,
    isTabVisible,
    conversations,
    friendshipData.friends,
    receiptById,
    refreshUnreadCount,
  ])

  // Recover missed personal messages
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

            [friend.id]: mergePersonalMessages(
              previous[friend.id] || [],
              history
            ),
          }))
        }

        if (!cancelled) {
          await refreshUnreadCount()
        }
      } catch {
        if (!cancelled) {
          setFriendshipError(
            'Unable to recover missed messages.'
          )
        }
      }
    }

    recoverMessages()

    return () => {
      cancelled = true
    }
  }, [connectionVersion, refreshUnreadCount])

  // Recover missed group messages
  useEffect(() => {
    if (connectionVersion === 0) return

    let cancelled = false

    async function recoverGroupMessages() {
      try {
        const currentGroups = await groupAPI.getGroups()

        for (const group of currentGroups) {
          if (cancelled) return

          const messages = await groupAPI.getMessages(
            group.id
          )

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

  // Load personal conversation
  async function handleLoadConversation(targetUserId) {
    const friend = approvedFriends.find(
      (user) => user.id === targetUserId
    )

    if (!friend) return

    try {
      const messages = await messagingAPI.getConversation(
        friend.id
      )

      const history = messages.map(formatPersonalMessage)

      setConversations((previous) => ({
        ...previous,

        [targetUserId]: mergePersonalMessages(
          previous[targetUserId] || [],
          history
        ),
      }))
    } catch (error) {
      setFriendshipError(getFriendshipError(error))
    }
  }

  function recentActivity(rows) {
    const latest = (rows || []).reduce((time, row) =>
      row.hidden || row.deletedAt ? time : Math.max(time, Date.parse(row.createdAt) || 0), 0)
    return latest
  }

  const forwardTargets = [
  ...approvedFriends.map(friend => ({
    kind: 'personal',
    id: friend.id,
    label: friend.displayName || friend.username,
    username: friend.username, avatar: friend.avatarUrl,
    recent: recentActivity(conversations[friend.id]),
  })),

  ...groups
    .filter(group => group.members.includes(userId))
    .map(group => ({
      kind: 'group',
      id: group.id,
      label: group.name, recent: recentActivity(groupConversations[group.id]),
    })),
]


  // Use the same activity timestamps for the lists and the recipient picker.
  const activity = new Map(forwardTargets.map(t => [t.kind + ':' + t.id, t.recent]))
  function newestFirst(rows, kind) {
    const time = row => activity.get(kind + ':' + row.id) || 0
    return [...rows].sort((a,b) => time(b) - time(a))
  }

async function handleMediaSend(kind, id, file, type, caption, meta) {

    const personal = kind === 'personal'

    const api = personal
      ? messagingAPI
      : groupAPI

    const item = await api.sendAttachment(
      id,
      file,
      type,
      caption, meta
    )

    const update = personal
      ? setConversations
      : setGroupConversations

    const merge = personal
      ? mergePersonalMessages
      : mergeGroupMessages

    const msg = personal
      ? formatPersonalMessage(item)
      : formatGroupMessage(item)

    update(prev => ({
      ...prev,
      [id]: merge(prev[id] || [], [msg])
    }))

    return true
  }

  function openForwardedChat(target) {
    setSearchQuery('')
    if (target.kind === 'group') {
      setSelectedGroupId(target.id)
      setActivePage('Groups')
      handleLoadGroupConversation(target.id)
    } else {
      setSelectedFriendId(target.id)
      setActivePage('Messages')
      handleLoadConversation(target.id)
    }
  }

  async function handleForwardMessage(target, text, source, album) {

    if (source?.attachment) {

      const file = await messageAttachmentAPI.get(
        source.groupId == null ? 'personal' : 'group',
        source.id
      )

      return handleMediaSend(
        target.kind,
        target.id,
        file,
        source.attachment.kind,
        text, { forwarded: true, album }
      )
    }
  return target.kind === 'personal'
    ? handleSendMessage(target.id, text, Boolean(source))
    : handleSendGroupMessage(target.id, text, Boolean(source))
}

  async function handleClearConversation(kind, conversationId) {
    const rows = await clearConversation(kind, conversationId)
    const update = previous => ({
      ...previous,
      [conversationId]: applyClearedHistory(previous[conversationId] || [], rows),
    })
    if (kind === 'group') setGroupConversations(update)
    else {
      setConversations(update)
      refreshUnreadCount()
    }
  }

  async function handleMessageAction(
    kind,
    messageId,
    payload
  ) {

    const item = await messageActionAPI.update(
      kind,
      messageId,
      payload
    )

    if (kind === 'personal') {

      const message = formatPersonalMessage(item)

      const friendId =
        message.senderId === userId
          ? message.receiverId
          : message.senderId

      setConversations(previous => ({

        ...previous,

        [friendId]: mergePersonalMessages(
          previous[friendId] || [],
          [message]
        ),

      }))

      refreshUnreadCount()

    } else {

      const message = formatGroupMessage(item)

      setGroupConversations(previous => ({

        ...previous,

        [message.groupId]: mergeGroupMessages(
          previous[message.groupId] || [],
          [message]
        ),

      }))
    }
  }

  // Send personal message
  async function handleSendMessage(targetUserId, messageText, forwarded = false) {
    const cleanMessage = messageText.trim()

    const friend = approvedFriends.find(
      (user) => user.id === targetUserId
    )

    if (
      !friend ||
      !cleanMessage ||
      cleanMessage.length > 2000 ||
      requestStatuses[targetUserId] !== 'accepted'
    ) {
      return false
    }

    setFriendshipError('')

    try {
      const item = await messagingAPI.sendMessage(
        friend.id,
        cleanMessage, forwarded
      )

      const newMessage = formatPersonalMessage(item)

      setConversations((previous) => {
        const history = previous[targetUserId] || []

        if (history.some((message) => message.id === item.id)) {
          return previous
        }

        return {
          ...previous,
          [targetUserId]: [...history, newMessage],
        }
      })

      return true
    } catch (error) {
      setFriendshipError(getFriendshipError(error))
      return false
    }
  }

  // Format group data using permanent member IDs
  function formatGroup(group) {
  return {
    id: group.id,
    name: group.name,
    createdBy: group.created_by.username,
    createdById: group.created_by.id,

    members: group.members.map((member) => member.id),

    memberDetails: group.members.map((member) => ({
      id: member.id,
      username: member.username,
      displayName: member.display_name || member.username,
      avatarUrl: getProfilePictureUrl(member.profile_picture),
    })),

    createdAt: group.created_at,
  }
}

  // Load groups
  useEffect(() => {
    let cancelled = false

    async function loadGroups() {
      try {
        const data = await groupAPI.getGroups()

        if (!cancelled) {
          setGroupsReady(true)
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

  // Create group using permanent member IDs
  async function handleCreateGroup(groupName, selectedMembers) {
    const cleanName = groupName.trim()

    if (cleanName.length < 3 || cleanName.length > 50) {
      return false
    }

    const memberIds = approvedFriends
      .filter((friend) =>
        selectedMembers.includes(friend.id)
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

        ...previous.filter(
          (group) => group.id !== newGroup.id
        ),
      ])

      return true
    } catch (error) {
      setFriendshipError(getFriendshipError(error))
      return false
    }
  }

  // Load group messages
  async function handleLoadGroupConversation(groupId) {
    const group = groups.find(
      (item) => item.id === groupId
    )

    if (!group || !group.members.includes(userId)) {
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

  // Reuse normal access checks after a reload, even before socket recovery.
  const restorePersonal = useEffectEvent(id => handleLoadConversation(id))
  const restoreGroup = useEffectEvent(id => handleLoadGroupConversation(id))
  const restoredOnce = useRef(false)
  useEffect(() => {
    if (restoredOnce.current) return
    if (initialLocation.page !== activePage) {
      restoredOnce.current = true
      queueMicrotask(() => setHistoryReady(true))
      return
    }
    if (activePage === 'Messages' && initialLocation.friend != null &&
        selectedFriendId === initialLocation.friend &&
        approvedFriends.some(friend => friend.id === selectedFriendId)) {
      restoredOnce.current = true
      queueMicrotask(() => restorePersonal(selectedFriendId).finally(() => setHistoryReady(true)))
    } else if (activePage === 'Groups' && selectedGroup &&
        selectedGroup.id === initialLocation.group) {
      restoredOnce.current = true
      queueMicrotask(() => restoreGroup(selectedGroup.id).finally(() => setHistoryReady(true)))
    }
  }, [initialLocation, activePage, selectedFriendId, approvedFriends, selectedGroup,
      conversations, groupConversations])

  // Owner-only add group member
  async function handleAddGroupMember(groupId, memberId) {
    const group = groups.find(
      (item) => item.id === groupId
    )

    if (!group || group.createdById !== userId) {
      return false
    }

    setFriendshipError('')

    try {
      const data = await groupAPI.addMember(
        groupId,
        memberId
      )

      setGroups((previous) =>
        previous.map((item) =>
          item.id === groupId
            ? formatGroup(data)
            : item
        )
      )

      return true
    } catch (error) {
      setFriendshipError(getFriendshipError(error))
      return false
    }
  }

  // Owner-only remove group member
  async function handleRemoveGroupMember(groupId, memberId) {
    const group = groups.find(
      (item) => item.id === groupId
    )

    if (
      !group ||
      group.createdById !== userId ||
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
              (member) => member.id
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

  // Send group message
  async function handleSendGroupMessage(groupId, messageText, forwarded = false) {
    const cleanMessage = messageText.trim()

    if (!cleanMessage || cleanMessage.length > 2000) {
      return false
    }

    const targetGroup = groups.find(
      (group) => group.id === groupId
    )

    if (
      !targetGroup ||
      !targetGroup.members.includes(userId)
    ) {
      return false
    }

    setFriendshipError('')

    try {
      const item = await groupAPI.sendMessage(
        groupId,
        cleanMessage, forwarded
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

  const restoringChat = (!friendshipError && !historyReady && activePage === initialLocation.page && (
      (activePage === 'Messages' && selectedFriendId != null && selectedFriendId === initialLocation.friend &&
        (!friendsReady || approvedFriends.some(friend => friend.id === selectedFriendId))) ||
      (activePage === 'Groups' && selectedGroupId != null && selectedGroupId === initialLocation.group &&
        (!groupsReady || !!selectedGroup))
    )) || undefined
  useEffect(() => {
    if (!restoringChat) return
    const timer = setTimeout(() => {
      setHistoryReady(true)
      setFriendshipError('Connection is slow. Refresh to retry if messages do not appear.')
    }, 12000)
    return () => clearTimeout(timer)
  }, [restoringChat])

  return (
    <main data-restoring={restoringChat} data-section={activePage} id="infinity-dashboard" className={`dashboard woi-dashboard ${
      activePage === 'Messages'
        ? 'woi-dashboard--chats'
        : ''
    }`}>

      <section className="dashboard-main">

        <MessageNotificationHost
          userId={userId}
          hidePopup={inChat}
        />

        {activePage !== 'Messages' && (
          <header className="dashboard-header">
            <div className="header-left">
              <div>
                <span className="header-eyebrow">
                  YOUR PERSONAL SPACE
                </span>

                <h2>{activePage}</h2>
              </div>
            </div>
          </header>
        )}

        <div className="dashboard-content">

          {friendshipError && (
            <p
              role="alert"
              style={{
                color: '#f87171',
                marginBottom: '16px',
              }}
            >
              {friendshipError}
            </p>
          )}

          {friendshipBusy && (
            <p
              role="status"
              style={{
                color: '#5eead4',
                marginBottom: '16px',
              }}
            >
              Processing request...
            </p>
          )}

          {activePage === 'Find people' ? (

            <section className="find-people-page directory">
              <div className="find-people-heading">
                <span className="section-label">World of Infinity</span>
                <h1>Find people</h1>
                <p>Search by username, name or full email address.</p>
              </div>

              <LensField className="find-people-search" onClear={() => setSearchQuery('')}>
                <input
                  type="search"
                  spellCheck={false} autoCapitalize="none"
                  placeholder="Username, name or email"
                  value={searchQuery}
                  onChange={(e) =>
                    setSearchQuery(e.target.value)
                  }
                  aria-label="Search by username, name or email"
                />
              </LensField>

              {lookup ? (

                <>

                  <div className="find-people-results-header">
                    <h2>Search results</h2>

                    <span role="status">
                      {waiting ? 'Searching…' : searchError ? 'Search unavailable' :
                        `Showing ${filteredUsers.length} ${filteredUsers.length === 1 ? 'user' : 'users'}`}
                    </span>
                  </div>

                  <div className="directoryResults" aria-busy={waiting}>
                  {filteredUsers.length > 0 ? (

                    <div className="user-results-grid">

                      {filteredUsers.map((user) => (
                        <UserCard
                          key={user.id}
                          userId={user.id}
                          displayName={user.displayName}
                          username={user.username}
                          avatarUrl={user.avatarUrl}
                          isOnline={user.isOnline}
                          requestStatus={
                            requestStatuses[user.id] || 'none'
                          }
                          onAddFriend={handleAddFriend}
                        />
                      ))}

                    </div>

                  ) : (

                    <div className="find-people-empty">

                      <Icon name="search" size={30} />

                      <h3>{waiting ? 'Searching…' : searchError || 'No users found'}</h3>

                      {!waiting && !searchError && <p>Check the spelling or enter the full email address.</p>}

                    </div>

                  )}
                  </div>
                </>
              ) : (
                <button type="button" className="directoryFriends"
                  onClick={() => { setSearchQuery(''); navigateToPage('Friends') }}>
                  <Icon name="users" size={22} />
                  <span>View friends and requests</span>
                  <span className="friendsArrow"><Icon name="arrow" size={20} /></span>
                </button>

              )}

            </section>

          ) : activePage === 'Friends' ? (

            <FriendsPage
              userId={userId}
              approvedFriends={approvedFriends}
              sentRequests={sentRequests}
              searchQuery={searchQuery}
              onSearchChange={setSearchQuery}
              searchUsers={filteredUsers}
              searchLoading={
                waiting
              }
              searchError={searchError}
              requestStatuses={requestStatuses}
              friendshipBusy={friendshipBusy}
              onAddFriend={handleAddFriend}
              onStartChat={(targetUserId) => {
                const isApproved = approvedFriends.some(
                  (friend) => friend.id === targetUserId
                )

                if (!isApproved) return

                setSearchQuery('')
                setSelectedFriendId(targetUserId)
                setActivePage('Messages')
                handleLoadConversation(targetUserId)
              }}
            />

          ) : activePage === 'Account' ? (

            <AccountPage
              currentUser={currentUser}
              onNavigate={navigateToPage}
              onLogout={() => { socketRef.current?.send({type:'signing_out'}); return onLogout() }}
            />

          ) : activePage === 'Your Profile' ? (

            <ProfilePage
              onNavigate={navigateToPage}
              currentUser={currentUser}
              isAdmin={isAdmin}
              onProfileUpdated={onProfileUpdated}
              onBack={() => setActivePage('Account')}
            />

          ) : activePage === 'Settings' ? (

            <SettingsPage
              currentUser={currentUser}
              onNavigate={navigateToPage}
              userId={userId}
              isAdmin={isAdmin}
              onBack={() => setActivePage('Account')}
              onAdminApprovals={() => setActivePage('Admin approvals')}
              onLogout={() => { socketRef.current?.send({type:'signing_out'}); return onLogout() }}
            />

          ) : activePage === 'Groups' ? (

            selectedGroup ? (

              <GroupChatPage
                onTyping={sendTyping}
                typingUserIds={Object.values(typingBySource).filter(t => t.group === selectedGroup.id).map(t => t.id)}
                onClearChat={handleClearConversation}
                key={selectedGroup.id}
                group={selectedGroup}
                userId={userId}
                messages={
                  groupConversations[selectedGroup.id] || []
                }
                forwardTargets={forwardTargets}
                onMediaSend={handleMediaSend} onForward={handleForwardMessage}
                onForwardComplete={openForwardedChat} pinCache={pinCache} setPinCache={setPinCache}
                approvedFriends={approvedFriends}
                onAddMember={handleAddGroupMember}
                onRemoveMember={handleRemoveGroupMember}
                onSendMessage={handleSendGroupMessage}
                onMessageAction={(id, payload) =>
                  handleMessageAction('group', id, payload)
                }
                onBack={() => setSelectedGroupId(null)}
              />

            ) : (

              <GroupsPage userId={userId} onPreview={warmRow}
                approvedFriends={approvedFriends}
                groups={newestFirst(groups, 'group')}
                onCreateGroup={handleCreateGroup}
                onOpenGroup={(groupId) => {
                  setSelectedGroupId(groupId)
                  handleLoadGroupConversation(groupId)
                }}
              />

            )

          ) : activePage === 'Messages' ? (

            <MessagesPage onPreview={warmRow}
                onClearChat={handleClearConversation}
              userId={userId}
              approvedFriends={newestFirst(approvedFriends, 'personal')}
              conversations={conversations}
              selectedFriendId={selectedFriendId}
              setSelectedFriendId={setSelectedFriendId}
              onSendMessage={handleSendMessage}
              forwardTargets={forwardTargets}
              onMediaSend={handleMediaSend} onForward={handleForwardMessage}
                onForwardComplete={openForwardedChat} pinCache={pinCache} setPinCache={setPinCache}
              onMessageAction={(id, payload) =>
                handleMessageAction('personal', id, payload)
              }
              onLoadConversation={handleLoadConversation}
              onTyping={sendTyping}
              typingUserIds={Object.values(typingBySource).filter(t => !t.group).map(t => t.id)}
              receiptById={receiptById}
              searchQuery={searchQuery}
              onSearchChange={setSearchQuery}
              searchUsers={filteredUsers}
              searchLoading={
                waiting
              }
              searchError={searchError}
              requestStatuses={requestStatuses}
              friendshipBusy={friendshipBusy}
              onAddFriend={handleAddFriend}
            />

          ) : activePage === 'Admin approvals' && isAdmin ? (

            <AdminApprovalsPage
              onBack={() => setActivePage('Settings')}
              pendingRequests={pendingApprovals}
              onApprove={handleApproveRequest}
              onReject={handleRejectRequest}
            />

          ) : (

            <OverviewPage
              username={username}
              approvedFriends={approvedFriends}
              conversations={conversations}
              sentRequests={sentRequests}
              onNavigate={navigateToPage}
            />

          )}

          <footer className="dashboard-footer">
            <span>© 2026 WORLD OF INFINITY</span>
            <span>MADE FOR CONNECTIONS</span>
          </footer>

        </div>

      </section>

      <footer className="woi-crystal-dock">

        <div className="woi-dock-brand">

          <img src={infinityLogo} alt="" />

          <div>
            <strong>World Of Infinity</strong>
            <span>Developed by Gaurav Mishra</span>
          </div>

        </div>

        <nav
          className="woi-dock-navigation"
          aria-label="Main navigation"
        >
          {navigation.map((item) => {
            const active =
              activePage === item.page ||
              (
                item.page === 'Messages' &&
                activePage === 'Find people'
              )

            return (
              <button
                type="button"
                key={item.page}
                className={`woi-dock-button ${
                  active ? 'is-active' : ''
                }`}
                aria-current={active ? 'page' : undefined}
                onClick={() => {
                  navigateToPage(item.page)

                  if (
                    item.page === 'Messages' ||
                    item.page === 'Friends'
                  ) {
                    setSearchQuery('')
                  }
                }}
              >
                <span className="dockGlyph">
                  <Icon name={item.icon} size={22} />

                {item.page === 'Messages' && unreadCount > 0 && (
                  <span
                    key={unreadCount} className="woi-unread-count"
                    aria-label={`${unreadCount} unread messages`}
                  >
                    {unreadCount > 99 ? '99+' : unreadCount}
                  </span>
                )}
                </span>
                <span>{item.label}</span>
              </button>
            )
          })}
        </nav>

        <div className="woi-dock-account">

          <button
            type="button"
            className={`woi-profile-button ${
              [
                'Account',
                'Your Profile',
                'Settings',
                'Admin approvals',
              ].includes(activePage)
                ? 'is-active'
                : ''
            }`}
            aria-label="Account"
            aria-current={
              activePage === 'Account'
                ? 'page'
                : undefined
            }
            onClick={() => setActivePage('Account')}
          >
            <AvatarContent user={{ username, avatarUrl: getProfilePictureUrl(currentUser.profile_picture) }} />
          </button>

        </div>

      </footer>

    </main>
  )
}

export default DashboardPage