import { useState } from 'react'
import Icon from '../components/Icon'

function MessagesPage({
  username,
  approvedFriends = [],
  conversations = {},
  selectedUsername,
  setSelectedUsername,
  onSendMessage,
  onLoadConversation,
}) {
  const [message, setMessage] = useState('')
  const [isSending, setIsSending] = useState(false)
  const selectedFriend = approvedFriends.find(
    (friend) => friend.username === selectedUsername
  )

  const messages = selectedFriend
    ? conversations[selectedFriend.username] || []
    : []

  async function handleSendMessage(e) {
  e.preventDefault()

  const cleanMessage = message.trim()

  if (!cleanMessage || !selectedFriend || isSending) return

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

  return (
    <section className="find-people-page">

      <div className="find-people-heading">
        <span className="section-label">
          YOUR CONVERSATIONS
        </span>

        <h1>
          Messages
          <span className="cyan-dot">.</span>
        </h1>

        <p>
          Connect and communicate with your approved friends.
        </p>
      </div>

      <div className="messages-layout">

        {/* CONVERSATION SIDEBAR */}

        <aside className="conversation-sidebar">

          <h2>Conversations</h2>

          {approvedFriends.length > 0 ? (

            <div className="conversation-list">

              {approvedFriends.map((friend) => {
                const history =
                  conversations[friend.username] || []

                const lastMessage =
                  history[history.length - 1]

                return (
                  <button
                    type="button"
                    key={friend.username}
                    className={`conversation-item ${
                      selectedUsername === friend.username
                        ? 'conversation-active'
                        : ''
                    }`}
                    onClick={() => {
                      setSelectedUsername(friend.username)
                      setMessage('')
                      onLoadConversation(friend.username)
                    }}
                  >

                    <div className="avatar">
                      {friend.displayName.charAt(0)}
                    </div>

                    <div className="conversation-info">

                      <strong>{friend.displayName}</strong>

                      <span>
                        {lastMessage
                          ? lastMessage.text
                          : 'Start a conversation'}
                      </span>

                    </div>

                    {friend.isOnline && (
                      <span className="online-dot" />
                    )}

                  </button>
                )
              })}

            </div>

          ) : (

            <div className="find-people-empty">

              <Icon name="users" size={28} />

              <h3>No connections yet</h3>

              <p>
                Approved friends will appear here.
              </p>

            </div>

          )}

        </aside>

        {/* CHAT WINDOW */}

        <div className="chat-window">

          {selectedFriend ? (

            <>

              {/* CHAT HEADER */}

              <header className="chat-header">

                <div className="avatar">
                  {selectedFriend.displayName.charAt(0)}
                </div>

                <div className="chat-user-info">

                  <h3>{selectedFriend.displayName}</h3>

                  <span>
                    {selectedFriend.isOnline
                      ? 'Online'
                      : 'Offline'}
                  </span>

                </div>

              </header>

              {/* MESSAGE HISTORY */}

              <div className="chat-messages">

                {messages.length > 0 ? (

                  messages.map((item) => (

                    <div
                      key={item.id}
                      className={`chat-message ${
                        item.sender === username
                          ? 'chat-message-sent'
                          : 'chat-message-received'
                      }`}
                    >

                      <p>{item.text}</p>

                      <span className="message-time">
                        {item.time}
                      </span>

                    </div>

                  ))

                ) : (

                  <div className="find-people-empty">

                    <Icon name="message" size={32} />

                    <h3>Start your conversation</h3>

                    <p>
                      Say hello to {selectedFriend.displayName}.
                    </p>

                  </div>

                )}

              </div>

              {/* MESSAGE INPUT */}

              <form
                className="chat-input-area"
                onSubmit={handleSendMessage}
              >

                <input
                  type="text"
                  placeholder="Type a message..."
                  aria-label="Type a message"
                  value={message}
                  maxLength={2000}
                  disabled={isSending}
                  onChange={(e) => setMessage(e.target.value)}
                />

                <button
                  type="submit"
                  className="chat-send-button"
                  disabled={!message.trim() || isSending}
                  aria-label="Send message"
                >

                  <Icon name="send" size={20} />

                </button>

              </form>

            </>

          ) : (

            <div className="find-people-empty">

              <Icon name="message" size={40} />

              <h3>Select a conversation</h3>

              <p>
                Choose an approved friend to start chatting.
              </p>

            </div>

          )}

        </div>

      </div>

    </section>
  )
}

export default MessagesPage