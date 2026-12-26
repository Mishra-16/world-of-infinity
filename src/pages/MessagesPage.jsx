import ClearChatButton from '../components/ClearChatButton'
import ChatDays from '../components/ChatDays'
import { useState, useRef, useEffect, useCallback } from 'react'

import Icon from '../components/Icon'
import AvatarContent from '../components/AvatarContent'
import ChatMediaControls from '../components/ChatMediaControls'
import MessageComposerInput from '../components/MessageComposerInput'
import useChatViewport, {
  focusChatComposer,
  keepComposerFocus,
} from '../components/useChatViewport'
import MessageActions, {
  useReplyDraft,
  ReplyPreview,
} from '../components/MessageActions'
import {
  useForwardSelection,
  ForwardSelectionBar,
} from '../components/ForwardSelection'
import {
  useChatPin,
  PinnedMessageBar
} from '../components/ChatPin'

function MessagesPage({
  userId,
  approvedFriends = [],
  conversations = {},
  selectedFriendId,
  setSelectedFriendId,
  onMediaSend,
  onSendMessage,
  onMessageAction,
  onClearChat,
  forwardTargets = [],
  onForward,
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
  const replyDraft = useReplyDraft(selectedFriendId)
  const [isSending, setIsSending] = useState(false)

  const typingRef = useRef({
    friendId: null,
    lastSent: 0,
    timer: null,
  })

  const selectedFriend = approvedFriends.find(
    (friend) => friend.id === selectedFriendId
  )

  const messages = selectedFriend
  ? (conversations[selectedFriend.id] || []).filter(
      item => !item.hidden
    )
  : []

  const forwardSelection = useForwardSelection(
    selectedFriendId,
    messages
  )

  const pinState = useChatPin(
    'personal',
    selectedFriendId
  )

  const {
  historyRef,
  handleHistoryScroll,
  scrollToBottom,
  jumpToLatest,
  showLatest,
  newCount,
} = useChatViewport(
  selectedFriend?.id ?? null,
  messages,
  userId,
  Boolean(selectedFriend)
)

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
  }, [selectedFriendId, stopTyping])

  function handleDraftChange(event) {
    const value = event.target.value

    setMessage(value)

    if (!selectedFriend || !value.trim()) {
      stopTyping()
      return
    }

    if (
      typingRef.current.friendId !== null &&
      typingRef.current.friendId !== selectedFriend.id
    ) {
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
  const outgoingMessage = replyDraft.prefix + cleanMessage

  if (!cleanMessage || !selectedFriend || isSending) {
    return
  }

  if (outgoingMessage.length > 2000) {
    window.alert(
      "Message and reply together must be at most 2000 characters."
    )
    return
  }

  focusChatComposer(e.currentTarget)
  stopTyping()
  setIsSending(true)

  try {
    const success = await onSendMessage(
      selectedFriend.id,
      outgoingMessage
    )

    if (success) {
      setMessage('')
      replyDraft.clear()
      scrollToBottom()
    }
  } finally {
    setIsSending(false)
  }
}
  
  const query = searchQuery.trim().toLowerCase()

  const matchingFriends = approvedFriends.filter(
    (friend) =>
      `${friend.displayName} ${friend.username}`
        .toLowerCase()
        .includes(query)
  )

  const approvedIds = new Set(
    approvedFriends.map((friend) => friend.id)
  )

  const discoveredUsers = query
    ? searchUsers.filter(
        (user) =>
          user.id !== userId &&
          !approvedIds.has(user.id)
      )
    : []

  function openConversation(friend) {
  stopTyping()
  setSelectedFriendId(friend.id)
  setMessage('')
  replyDraft.clear()
  onLoadConversation(friend.id)
}

function closeConversation() {
  stopTyping()
  setMessage('')
  replyDraft.clear()
  setSelectedFriendId(null)
}

  return (
    <section className={`woi-chats ${
      selectedFriend ? 'woi-chats--selected' : ''
    }`}>

      <aside className="woi-conversations">

        <h1 className="woi-chats-title">Chats</h1>

      <div className="woi-chat-search">

        <Icon name="search" size={23} />

        <input
          type="search"
          placeholder="Search people or chats"
          aria-label="Search people or chats"
          value={searchQuery}
          onChange={(event) =>
            onSearchChange(event.target.value)
          }
        />

        {searchQuery.length > 0 && (
          <button
            type="button"
            className="woi-search-clear"
            aria-label="Clear search"
            title="Clear search"
            onClick={() => onSearchChange('')}
          >
            <Icon name="close" size={17} />
          </button>
        )}

      </div>

        <div className="woi-conversation-scroll">

          {matchingFriends.map((friend) => {
            const history = (conversations[friend.id] || []).filter(
              item => !item.hidden
            )

            const lastMessage = history[history.length - 1]

            const isTyping = typingUserIds.includes(friend.id)

            return (
              <button
                type="button"
                key={friend.id}
                className={`woi-conversation ${
                  selectedFriendId === friend.id
                    ? 'is-selected'
                    : ''
                }`}
                onClick={() => openConversation(friend)}
              >

                <div className="woi-crystal-avatar">

                  <AvatarContent user={friend} />

                  {friend.isOnline && (
                    <span
                      className="woi-online-dot"
                      style={{ zIndex: 1 }}
                    />
                  )}

                </div>

                <div className="woi-conversation-details">

                  <strong>{friend.displayName}</strong>

                  <span className={isTyping ? 'woi-typing' : ''}>
                    {isTyping
                      ? 'Typing...'
                      : lastMessage?.text || lastMessage?.mediaLabel || 'Start a conversation'}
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

              {searchError && (
                <p role="alert">{searchError}</p>
              )}

              {!searchLoading && !searchError &&
                discoveredUsers.length === 0 && (
                  <p>No additional users found.</p>
                )}

              {discoveredUsers.map((user) => {
                const pending =
                  requestStatuses[user.id] === 'pending'

                return (
                  <div
                    key={user.id}
                    className="woi-person-result"
                  >

                    <div className="woi-crystal-avatar">
                      <AvatarContent user={user} />
                    </div>

                    <div className="woi-conversation-details">

                      <strong>{user.displayName}</strong>

                      <span>@{user.username}</span>

                    </div>

                    <button
                      type="button"
                      className="woi-add-friend"
                      disabled={pending || friendshipBusy}
                      onClick={() => onAddFriend(user.id)}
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
                <AvatarContent user={selectedFriend} />
              </div>

              <div className="woi-chat-contact">

                <h2>{selectedFriend.displayName}</h2>

                <span aria-live="polite">

                  {typingUserIds.includes(selectedFriend.id) ? (

                    <span className="woi-typing">
                      Typing...
                    </span>

                  ) : (

                    <>

                      <span className={`woi-status-dot ${
                        selectedFriend.isOnline
                          ? 'is-online'
                          : ''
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

              <ClearChatButton
              key={selectedFriend.id}
              kind="personal"
              conversationId={selectedFriend.id}
              disabled={isSending || forwardSelection.active}
              onClearChat={onClearChat}
              onCleared={() => { replyDraft.clear(); scrollToBottom() }}
            />
          </header>

          <PinnedMessageBar
              pinState={pinState}
              messages={(conversations[selectedFriend.id] || [])}
              userId={userId}
            />

            <div className="woi-chat-wallpaper">
              {showLatest && (
                <button
                  type="button"
                  className="woiJump"
                  onClick={jumpToLatest}
                  aria-label={`Jump to latest, ${newCount} new messages`}
                >
                  <svg
                    width="22"
                    height="22"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <path d="M12 4v16" />
                    <path d="m5 13 7 7 7-7" />
                  </svg>

                  {newCount > 0 && (
                    <span className="woiJump-count">
                      {newCount}
                    </span>
                  )}
                </button>
              )}

              <div
                className="woi-chat-history"
                ref={historyRef}
                onScroll={handleHistoryScroll}
              >

                <ChatDays messages={messages}>
                  {item => (
                    <MessageActions
                      messages={messages}
                      kind="personal"
                      key={item.id}
                      item={item}
                      userId={userId}
                      onAction={onMessageAction}
                      onReply={replyDraft.select}
                      forwardTargets={forwardTargets}
                      onForward={onForward}
                      forwardSelection={forwardSelection}
                      pinState={pinState}
                    >

                      {item.time}

                      {item.senderId === userId &&
                        !item.deletedAt &&
                        renderReceipt(item)}

                    </MessageActions>
                  )}
                </ChatDays>

                {messages.length === 0 && (
                  <div className="woi-chat-empty">

                    <Icon name="message" size={32} />

                    <h3>Start your conversation</h3>

                    <p>
                      Say hello to {selectedFriend.displayName}.
                    </p>

                  </div>
                )}

              </div>

            </div>

            {forwardSelection.active ? (

              <ForwardSelectionBar
                selection={forwardSelection}
                targets={forwardTargets}
                onForward={onForward}
              />

            ) : (

              <ReplyPreview reply={replyDraft} />

            )}

            <form
              className="woi-chat-composer"
              hidden={forwardSelection.active}
              onSubmit={handleSendMessage}
            >

              <ChatMediaControls
                key={selectedFriend.id}
                disabled={isSending}
                initialCaption={message}

                onSend={async (file, type, caption) => {

                  const text = replyDraft.prefix
                    ? replyDraft.prefix + (
                        caption || ({
                          image: 'Photo',
                          audio: 'Voice message',
                          video: 'Video'
                        })[type]
                      )
                    : caption

                  const ok = await onMediaSend(
                    'personal',
                    selectedFriend.id,
                    file,
                    type,
                    text
                  )

                  if (ok) {
                    setMessage('')
                    replyDraft.clear()
                    scrollToBottom()
                  }

                  return ok
                }}
              />

              <MessageComposerInput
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
                onPointerDown={keepComposerFocus}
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