import { useState } from 'react'
import Icon from '../components/Icon'

function GroupChatPage({
  group,
  messages = [],
  username,
  approvedFriends = [],
  onAddMember,
  onRemoveMember,
  onSendMessage,
  onBack,
}) {
  const [message, setMessage] = useState('')
const [isSending, setIsSending] = useState(false)
const [showMembers, setShowMembers] = useState(false)
const [selectedMemberId, setSelectedMemberId] = useState('')
const [isManagingMembers, setIsManagingMembers] = useState(false)
const [memberError, setMemberError] = useState('')

const isCreator = group.createdBy === username

const availableFriends = approvedFriends.filter(
  (friend) => !group.members.includes(friend.username)
)

async function handleAddMember() {
  if (!isCreator || !selectedMemberId || isManagingMembers) {
    return
  }

  setIsManagingMembers(true)
  setMemberError('')

  try {
    const success = await onAddMember(
      group.id,
      Number(selectedMemberId)
    )

    if (success) {
      setSelectedMemberId('')
    } else {
      setMemberError('Unable to add member.')
    }
  } catch {
    setMemberError('Unable to add member.')
  } finally {
    setIsManagingMembers(false)
  }
}

async function handleRemoveMember(memberId) {
  if (
    !isCreator ||
    isManagingMembers ||
    memberId === group.createdById
  ) {
    return
  }

  setIsManagingMembers(true)
  setMemberError('')

  try {
    const success = await onRemoveMember(
      group.id,
      memberId
    )

    if (!success) {
      setMemberError('Unable to remove member.')
    }
  } catch {
    setMemberError('Unable to remove member.')
  } finally {
    setIsManagingMembers(false)
  }
}
  async function handleSendMessage(e) {
  e.preventDefault()

  const cleanMessage = message.trim()

  if (
    !cleanMessage ||
    cleanMessage.length > 2000 ||
    !group ||
    isSending
  ) {
    return
  }

  setIsSending(true)

  try {
    const success = await onSendMessage(
      group.id,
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

      {/* GROUP HEADING */}

      <div className="find-people-heading">

        <button
          type="button"
          className="text-button"
          onClick={onBack}
        >
          ← Back to groups
        </button>

        <span className="section-label">
          GROUP CONVERSATION
        </span>

        <h1>
          {group.name}
          <span className="cyan-dot">.</span>
        </h1>

        <p>
          Connect and communicate with your group members.
        </p>

      </div>

      {/* GROUP CHAT WINDOW */}

      <div className="chat-window">

        {/* GROUP HEADER */}

        <header className="chat-header">

          <div className="avatar">
            <Icon name="users" size={22} />
          </div>

          <div className="chat-user-info">

            <h3>{group.name}</h3>

            <span>
              {group.members.length} members
            </span>

          </div>

          <button
            type="button"
            className="text-button"
            style={{ marginLeft: 'auto' }}
            onClick={() =>
              setShowMembers((previous) => !previous)
            }
          >
            <Icon name="users" size={18} />

            {showMembers ? 'Hide members' : 'View members'}

          </button>

        </header>

        {/* GROUP MEMBERS */}

{showMembers && (
  <div
    className="group-members-list"
    style={{ padding: '16px', maxHeight: '320px' }}
  >
    {group.memberDetails.map((member) => (
      <div
        key={member.id}
        className="group-member-option"
      >
        <div className="avatar">
          {member.username.charAt(0).toUpperCase()}
        </div>

        <div className="conversation-info">
          <strong>
            @{member.username}
            {member.username === username ? ' (You)' : ''}
          </strong>

          <span>
            {member.id === group.createdById
              ? 'Group creator'
              : 'Member'}
          </span>
        </div>

        {isCreator && member.id !== group.createdById && (
          <button
            type="button"
            className="admin-reject-button"
            style={{ marginLeft: 'auto' }}
            disabled={isManagingMembers}
            onClick={() => handleRemoveMember(member.id)}
          >
            Remove
          </button>
        )}
      </div>
    ))}

    {isCreator && (
      <div style={{ marginTop: '16px' }}>
        <h3>Add a member</h3>

        {availableFriends.length > 0 ? (
          <>
            <select
              aria-label="Select a friend to add"
              value={selectedMemberId}
              disabled={isManagingMembers}
              onChange={(e) => {
                setSelectedMemberId(e.target.value)
                setMemberError('')
              }}
              style={{
                width: '100%',
                padding: '10px',
                marginTop: '10px',
                marginBottom: '10px',
                background: '#14252b',
                color: '#ffffff',
                border: '1px solid #294f50',
                borderRadius: '8px',
              }}
            >
              <option value="">Select a friend</option>

              {availableFriends.map((friend) => (
                <option key={friend.id} value={friend.id}>
                  @{friend.username}
                </option>
              ))}
            </select>

            <button
              type="button"
              className="admin-approve-button"
              disabled={
                !selectedMemberId || isManagingMembers
              }
              onClick={handleAddMember}
            >
              Add member
            </button>
          </>
        ) : (
          <p>No additional approved friends available.</p>
        )}
      </div>
    )}

    {isManagingMembers && (
      <p role="status">Updating members...</p>
    )}

    {memberError && (
      <p className="group-form-error" role="alert">
        {memberError}
      </p>
    )}
  </div>
)}

        {/* GROUP MESSAGE HISTORY */}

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

                <span
                  style={{
                    color: '#5eead4',
                    fontSize: '12px',
                  }}
                >
                  {item.sender === username
                    ? 'You'
                    : `@${item.sender}`}
                </span>

                <p>{item.text}</p>

                <span className="message-time">
                  {item.time}
                </span>

              </div>

            ))

          ) : (

            <div className="find-people-empty">

              <Icon name="message" size={36} />

              <h3>Start the group conversation</h3>

              <p>
                Send the first message to {group.name}.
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
            placeholder="Message your group..."
            aria-label="Type a group message"
            value={message}
            maxLength={2000}
            disabled={isSending}
            onChange={(e) => setMessage(e.target.value)}
          />

          <button
            type="submit"
            className="chat-send-button"
            disabled={!message.trim() || isSending}
            aria-label="Send group message"
          >
            <Icon name="send" size={20} />
          </button>

        </form>

      </div>

    </section>
  )
}

export default GroupChatPage