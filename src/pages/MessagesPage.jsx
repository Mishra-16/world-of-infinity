import { useState, useRef, useEffect, useCallback } from 'react'
import Icon from '../components/Icon'

function MessagesPage({
  username,
  approvedFriends = [],
  conversations = {},
  selectedUsername,
  setSelectedUsername,
  onSendMessage,
  onLoadConversation,
  onTyping,
  typingUserIds = [],
  receiptById = {},
  searchQuery = '',
  onSearchChange,
  searchUsers = [],
  searchLoading = false,
  searchError = '',
  requestStatuses = {},
  friendshipBusy = false,
  onAddFriend,
}) {
  const [message, setMessage] = useState('')
  const [isSending, setIsSending] = useState(false)

  const typingRef = useRef({
    friendId: null,
    lastSent: 0,
    timer: null,
  })

  const selectedFriend = approvedFriends.find(
    (friend) => friend.username === selectedUsername
  )

  const messages = selectedFriend
    ? conversations[selectedFriend.username] || []
    : []

  const stopTyping = useCallback(() => {
    const current = typingRef.current

    clearTimeout(current.timer)

    if (current.friendId !== null) {
      onTyping?.(current.friendId, false)
    }

    typingRef.current = {
      friendId: null,
      lastSent: 0,
      timer: null,
    }
  }, [onTyping])

  useEffect(() => {
    return () => stopTyping()
  }, [selectedUsername, stopTyping])

  function handleDraftChange(event) {
    const value = event.target.value

    setMessage(value)

    if (!selectedFriend || !value.trim()) {
      stopTyping()
      return
    }

    if (typingRef.current.friendId !== selectedFriend.id) {
      stopTyping()
    }

    const current = typingRef.current
    const now = event.timeStamp

    if (
      current.friendId === null ||
      now - current.lastSent >= 1500
    ) {
      if (onTyping?.(selectedFriend.id, true)) {
        current.friendId = selectedFriend.id
        current.lastSent = now
      }
    }

    clearTimeout(current.timer)
    current.timer = setTimeout(stopTyping, 2000)
  }

  function renderReceipt(item) {
    const receipt = receiptById[item.id]

    const isRead = Boolean(
      item.isRead || receipt?.isRead
    )

    const isDelivered = Boolean(
      isRead || item.isDelivered || receipt?.isDelivered
    )

    const label = isRead
      ? 'Read'
      : isDelivered
        ? 'Delivered'
        : 'Sent'

    return (
      <span
        role="img"
        title={label}
        aria-label={label}
        style={{
          marginLeft: '7px',
          color: isRead ? '#38bdf8' : '#cbd5e1',
          fontWeight: 700,
        }}
      >
        {isDelivered ? '✓✓' : '✓'}
      </span>
    )
  }

  async function handleSendMessage(e) {
    e.preventDefault()

    const cleanMessage = message.trim()

    if (!cleanMessage || !selectedFriend || isSending) {
      return
    }

    stopTyping()
    setIsSending(true)

    try {
      const success = await onSendMessage(
        selectedFriend.username,
        cleanMessage
      )

      if (success) {
        setMessage('')
      }
    } finally {
      setIsSending(false)
    }
  }

  const query = searchQuery.trim().toLowerCase()

  const matchingFriends = approvedFriends.filter((friend) =>
    `${friend.displayName} ${friend.username}`.toLowerCase().includes(query)
  )

  const approvedNames = new Set(
    approvedFriends.map((friend) => friend.username)
  )

  const discoveredUsers = query
    ? searchUsers.filter(
        (user) =>
          user.username !== username &&
          !approvedNames.has(user.username)
      )
    : []

  function openConversation(friend) {
    stopTyping()
    setSelectedUsername(friend.username)
    setMessage('')
    onLoadConversation(friend.username)
  }

  function closeConversation() {
    stopTyping()
    setMessage('')
    setSelectedUsername('')
  }

  return (
    <section className={`woi-chats ${
      selectedFriend ? 'woi-chats--selected' : ''
    }`}>

      <aside className="woi-conversations">

        <h1 className="woi-chats-title">Chats</h1>

        <label className="woi-chat-search">
          <Icon name="search" size={23} />

          <input
            type="search"
            placeholder="Search people or chats"
            aria-label="Search people or chats"
            value={searchQuery}
            onChange={(event) => onSearchChange(event.target.value)}
          />

          {searchQuery && (
            <button
              type="button"
              aria-label="Clear search"
              onClick={() => onSearchChange('')}
            >
              <Icon name="close" size={17} />
            </button>
          )}
        </label>

        <div className="woi-conversation-scroll">

          {matchingFriends.map((friend) => {
            const history = conversations[friend.username] || []
            const lastMessage = history[history.length - 1]
            const isTyping = typingUserIds.includes(friend.id)

            return (
              <button
                type="button"
                key={friend.username}
                className={`woi-conversation ${
                  selectedUsername === friend.username ? 'is-selected' : ''
                }`}
                onClick={() => openConversation(friend)}
              >
                <div className="woi-crystal-avatar">
                  {friend.displayName.charAt(0).toUpperCase()}

                  {friend.isOnline && (
                    <span className="woi-online-dot" />
                  )}
                </div>

                <div className="woi-conversation-details">
                  <strong>{friend.displayName}</strong>
                  <span className={isTyping ? 'woi-typing' : ''}>
                    {isTyping
                      ? 'Typing...'
                      : lastMessage?.text || 'Start a conversation'}
                  </span>
                </div>

                {lastMessage && (
                  <time className="woi-list-time">
                    {lastMessage.time}
                  </time>
                )}
              </button>
            )
          })}

          {!query && approvedFriends.length === 0 && (
            <div className="woi-chat-empty">
              <Icon name="users" size={30} />
              <h3>No connections yet</h3>
              <p>Search for people to send a friend request.</p>
            </div>
          )}

          {query && (
            <div className="woi-discover-results">
              <h3>People</h3>

              {searchLoading && <p>Searching...</p>}
              {searchError && <p role="alert">{searchError}</p>}

              {!searchLoading && !searchError &&
                discoveredUsers.length === 0 && (
                  <p>No additional users found.</p>
                )}

              {discoveredUsers.map((user) => {
                const pending = requestStatuses[user.username] === 'pending'

                return (
                  <div key={user.id} className="woi-person-result">

                    <div className="woi-crystal-avatar">
                      {user.displayName.charAt(0).toUpperCase()}
                    </div>

                    <div className="woi-conversation-details">
                      <strong>{user.displayName}</strong>
                      <span>@{user.username}</span>
                    </div>

                    <button
                      type="button"
                      className="woi-add-friend"
                      disabled={pending || friendshipBusy}
                      onClick={() => onAddFriend(user.username)}
                    >
                      {pending ? 'Pending' : 'Add'}
                    </button>
                  </div>
                )
              })}
            </div>
          )}

        </div>
      </aside>

      <div className="woi-chat-window">

        {selectedFriend ? (
          <>
            <header className="woi-chat-header">

              <button
                type="button"
                className="woi-chat-back"
                aria-label="Back to chats"
                onClick={closeConversation}
              >
                <Icon name="arrow" size={22} />
              </button>

              <div className="woi-crystal-avatar">
                {selectedFriend.displayName.charAt(0).toUpperCase()}
              </div>

              <div className="woi-chat-contact">
                <h2>{selectedFriend.displayName}</h2>

                <span aria-live="polite">
                  {typingUserIds.includes(selectedFriend.id) ? (
                    <span className="woi-typing">Typing...</span>
                  ) : (
                    <>
                      <span className={`woi-status-dot ${
                        selectedFriend.isOnline ? 'is-online' : ''
                      }`} />
                      {selectedFriend.isOnline === true
                        ? 'Online'
                        : selectedFriend.isOnline === false
                          ? 'Offline'
                          : 'Status unavailable'}
                    </>
                  )}
                </span>
              </div>
            </header>

            <div className="woi-chat-wallpaper">
              <div className="woi-chat-history">

                {messages.map((item) => (
                  <div
                    key={item.id}
                    className={`woi-message-bubble ${
                      item.sender === username
                        ? 'woi-message-sent'
                        : 'woi-message-received'
                    }`}
                  >
                    <p>{item.text}</p>

                    <span className="woi-message-time">
                      {item.time}
                      {item.sender === username && renderReceipt(item)}
                    </span>
                  </div>
                ))}

                {messages.length === 0 && (
                  <div className="woi-chat-empty">
                    <Icon name="message" size={32} />
                    <h3>Start your conversation</h3>
                    <p>Say hello to {selectedFriend.displayName}.</p>
                  </div>
                )}

              </div>
            </div>

            <form
              className="woi-chat-composer"
              onSubmit={handleSendMessage}
            >
              <input
                type="text"
                placeholder="Type a message..."
                aria-label="Type a message"
                value={message}
                maxLength={2000}
                disabled={isSending}
                onChange={handleDraftChange}
                onBlur={stopTyping}
              />

              <button
                type="submit"
                className="woi-send-button"
                disabled={!message.trim() || isSending}
                aria-label="Send message"
              >
                <Icon name="send" size={24} />
              </button>
            </form>
          </>
        ) : (
          <div className="woi-chat-wallpaper woi-chat-placeholder">
            <div className="woi-chat-empty">
              <Icon name="message" size={36} />
              <h3>Select a conversation</h3>
              <p>Choose an approved friend to start chatting.</p>
            </div>
          </div>
        )}

      </div>
    </section>
  )
}

export default MessagesPage
