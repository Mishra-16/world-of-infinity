import useMessageSearch from '../components/useMessageSearch'
import { MemberFilter } from '../components/LensField'
import { filterMembers } from '../components/filterMembers'
import TypingLine from '../components/TypingLine'
import useTyping from '../components/useTyping'
import { useChatInteractions } from '../components/ChatInteraction'
import { ChatSendButton, useTextOutbox } from '../components/ChatTextSend'
import ClearChatButton from '../components/ClearChatButton'
import { useState } from 'react'
import ChatDays from '../components/ChatDays'
import Icon from '../components/Icon'
import './GroupChatPage.css'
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

function getGroupInitials(name) {
  return String(name)
    .trim()
    .split(/[\s_-]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => word.charAt(0).toUpperCase())
    .join('') || '?'
}

function GroupChatPage({
  group,
  messages: allMessages = [],
  userId,
  approvedFriends = [],
  onAddMember,
  onRemoveMember,
  onMediaSend,
  onSendMessage,
  onMessageAction,
  onTyping, typingUserIds = [],
  onClearChat,
  forwardTargets = [],
  onForward, onForwardComplete, pinCache, setPinCache,
  onBack,
}) {
  const writers = group.memberDetails.filter(m => m.id !== userId && typingUserIds.includes(m.id))
  const messages = allMessages.filter(
    item => !item.hidden
  )
  const forwardSelection = useForwardSelection(
    group.id,
    messages
  )

  const pinState = useChatPin(
    'group',
    group.id, pinCache, setPinCache
  )

  const {typing, stopTyping} = useTyping(group.id, onTyping, true)
  const [message, setMessage] = useState('')
  const lookup = useMessageSearch(group.id)
  const replyDraft = useReplyDraft(group.id)
  const interactions = useChatInteractions()
  const outbox = useTextOutbox(onSendMessage, group.id)
  const isSending = outbox.pending
  const [messageError, setMessageError] = useState('')
  const [showMembers, setShowMembers] = useState(false)
  const [showAddForm, setShowAddForm] = useState(false)
  const [memberQuery, setMemberQuery] = useState('')
  const [selectedMemberId, setSelectedMemberId] = useState('')
  const [isManagingMembers, setIsManagingMembers] = useState(false)
  const [memberError, setMemberError] = useState('')

  const {
  historyRef,
  handleHistoryScroll,
  scrollToBottom,
  jumpToLatest,
  handleJumpRelease,
  visitOriginal,
  showLatest,
  newCount,
} = useChatViewport(
  group.id,
  messages,
  userId,
  !showMembers,
  replyDraft.prefix
)

  // Creator identification using permanent user ID
  const isCreator = group.createdById === userId

  // Exclude existing members using permanent user IDs
  const availableFriends = approvedFriends.filter(
    (friend) => !group.members.includes(friend.id)
  )

  async function handleAddMember() {
    if (
      !isCreator ||
      !selectedMemberId ||
      isManagingMembers
    ) {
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
        setShowAddForm(false)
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

  function handleSendMessage(e) {
    e.preventDefault()

    if (forwardSelection.active || document.querySelector('.woi-keyboard-overlay, .woi-centered-action')) return
    const cleanMessage = message.trim()

    const outgoingMessage =
      replyDraft.prefix + cleanMessage

    if (!cleanMessage || !group) {
      return
    }

    if (outgoingMessage.length > 2000) {
      setMessageError(
        'Message and reply together must be at most 2000 characters.'
      )
      return
    }

    focusChatComposer(e.currentTarget)
    setMessageError('')
    stopTyping()
    setMessage('')
    replyDraft.clear()
    outbox.enqueue(outgoingMessage, cleanMessage)
    scrollToBottom()
  }

  return (
    <section className="woi-group-chat-page">

      <div
        className={`woi-chats woi-chats--selected
          woi-groupchat-layout ${
            showMembers ? 'is-showing-members' : ''
          }`}
      >

        <aside className="woi-conversations woi-groupchat-sidebar">

          <button
            type="button"
            className="woi-group-glass-button
              woi-groupchat-mobile-only"
            onClick={() => setShowMembers(false)}
          >
            ← Back to chat
          </button>

          <div className="woi-groupchat-summary">

            <div className="woi-crystal-avatar">
              {getGroupInitials(group.name)}
            </div>

            <div className="woi-groupchat-summary-info">

              <h2>{group.name}</h2>

              <p>Created by @{group.createdBy}</p>

            </div>

          </div>

          <div className="woi-groupchat-members-heading">

            <h3>Members ({group.members.length})</h3>

            {isCreator && (
              <button
                type="button"
                className="woi-group-glass-button
                  woi-group-primary
                  woi-groupchat-small-button"
                data-dismiss={showAddForm ? '' : undefined} aria-expanded={showAddForm}
                disabled={isManagingMembers}
                onClick={() => {
                  setMemberQuery('')
                  setShowAddForm((previous) => !previous)
                }}
              >
                {showAddForm ? 'Close' : 'Add members'}
              </button>
            )}

          </div>

          {/* ADD GROUP MEMBER */}

          {isCreator && showAddForm && (

            <div className="woi-groupchat-add-form">

              {availableFriends.length > 0 ? (

                <>

                  <MemberFilter value={memberQuery} disabled={isManagingMembers}
                    onChange={value => { setMemberQuery(value); setSelectedMemberId('') }} />
                  <div className="woi-group-member-select">
                    <select
                      className="woi-group-name-input"
                      aria-label="Select a friend to add"
                      value={selectedMemberId}
                      disabled={isManagingMembers}
                      onChange={(e) => {
                        setSelectedMemberId(e.target.value)
                        setMemberError('')
                      }}
                    >
                      <option value="">
                        Select a friend
                      </option>

                      {filterMembers(availableFriends, memberQuery).map((friend) => (
                        <option
                          key={friend.id}
                          value={friend.id}
                        >
                          @{friend.username}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="woi-groupchat-add-actions">

                    <button
                      type="button"
                      className="woi-group-glass-button
                        woi-group-primary
                        woi-groupchat-small-button"
                      disabled={
                        !selectedMemberId || isManagingMembers
                      }
                      onClick={handleAddMember}
                    >
                      Add member
                    </button>

                    <button data-dismiss=""
                      type="button"
                      className="woi-group-glass-button
                        memberCancel woi-groupchat-small-button"
                      disabled={isManagingMembers}
                      onClick={() => {
                        setShowAddForm(false)
                        setSelectedMemberId('')
                        setMemberError('')
                      }}
                    >
                      Cancel
                    </button>

                  </div>

                </>

              ) : (

                <p>No additional approved friends available.</p>

              )}

            </div>

          )}

          {/* GROUP MEMBERS */}

          <div className="woi-groupchat-member-list">

            {group.memberDetails.map((member) => (

              <div
                key={member.id}
                className="woi-groupchat-member"
              >

                <div className="woi-crystal-avatar">
                  <AvatarContent user={member} />
                </div>

                <div className="woi-groupchat-member-info">

                  <strong>
                    {member.displayName || member.username}

                    {member.id === userId
                      ? ' (You)'
                      : ''}
                  </strong>

                  <small>@{member.username}</small>

                </div>

                {member.id === group.createdById ? (

                  <span className="woi-groupchat-owner">
                    Owner
                  </span>

                ) : isCreator && (

                  <button
                    type="button"
                    className="woi-group-glass-button
                      woi-groupchat-small-button"
                    disabled={isManagingMembers}
                    onClick={() =>
                      handleRemoveMember(member.id)
                    }
                  >
                    Remove
                  </button>

                )}

              </div>

            ))}

          </div>

          {isManagingMembers && (
            <p
              className="woi-groupchat-status"
              role="status"
            >
              Updating members...
            </p>
          )}

          {memberError && (
            <p
              className="woi-groupchat-error"
              role="alert"
            >
              {memberError}
            </p>
          )}

        </aside>

        <div className="woi-chat-window" {...interactions}>
          <div className="crystalScene" aria-hidden="true" />

          <header className="woi-chat-header">
            <button
              type="button"
              className="woi-chat-back woi-groupchat-back"
              aria-label="Back to groups"
              onClick={onBack}
            >
              <Icon name="arrow" size={22} />
            </button>

            <div className="woi-crystal-avatar">
              {getGroupInitials(group.name)}
            </div>

            <div className="woi-chat-contact">

              <h2>{group.name}</h2>

              <span>
                {group.members.length}{' '}
                {group.members.length === 1
                  ? 'member'
                  : 'members'}
              </span>

            </div>

            <button
              type="button"
              className="woi-group-glass-button
                woi-groupchat-mobile-only
                woi-groupchat-small-button"
              onClick={() => setShowMembers(true)}
            >
              <Icon name="users" size={17} />
              Members
            </button>

            {lookup.control}
              <ClearChatButton userId={userId}
              key={group.id}
              kind="group"
              conversationId={group.id}
              disabled={isSending || forwardSelection.active}
              onDelete={onBack}
              onClearChat={onClearChat}
              onCleared={() => { replyDraft.clear(); scrollToBottom() }}
            />
          </header>

          <PinnedMessageBar key={group.id} onVisit={visitOriginal}
            pinState={pinState}
            messages={allMessages}
            userId={userId}
          />

          <div className="woi-chat-wallpaper">

            {showLatest && (
  <button
    type="button"
    className="woiJump"
    onPointerDown={keepComposerFocus}
    onMouseDown={keepComposerFocus}
    onPointerUp={handleJumpRelease}
    onClick={jumpToLatest}
    aria-label={`Scroll to latest, ${newCount} new messages`}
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
      aria-hidden="true"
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

              <ChatDays selection={forwardSelection} messages={lookup.filter(messages)}>
                {(item, index) => {

                  // Determine message direction by permanent ID
                  const isSent = item.senderId === userId

                  const sender = group.memberDetails.find(
                    (member) => member.id === item.senderId
                  )

                  const senderName =
                    sender?.displayName || item.sender

                  return (

                    <article
                      key={item.id}
                      data-new-sender={index > 0 && messages[index - 1].senderId !== item.senderId || undefined}
                      className={`woi-groupchat-message ${
                        isSent
                          ? 'woi-groupchat-message--sent'
                          : 'woi-groupchat-message--received'
                      }`}
                    >

                      {!isSent && (
                        <div className="woi-crystal-avatar">
                          <AvatarContent
                            user={sender}
                            fallback={senderName.charAt(0).toUpperCase()}
                          />
                        </div>
                      )}

                      <div className="woi-groupchat-message-content">

                        {!isSent && (
                          <span className="woi-groupchat-sender">
                            {senderName}
                          </span>
                        )}

                        <MessageActions
                          messages={messages}
                          kind="group"
                          item={item}
                          userId={userId}
                          onAction={onMessageAction}
                          onVisit={visitOriginal}
                          onReply={(...args) => { scrollToBottom(); replyDraft.select(...args) }}
                          forwardTargets={forwardTargets}
                          onForward={onForward}
                          forwardSelection={forwardSelection}
                          pinState={pinState}
                        >
                          {item.time}
                        </MessageActions>

                      </div>

                    </article>

                  )
                }}
              </ChatDays>

              <TypingLine active={writers.length > 0} members={writers}/>

              {messages.length === 0 && !writers.length && (

                <div className="woi-chat-empty">

                  <Icon name="message" size={32} />

                  <h3>Start the group conversation</h3>

                  <p>
                    Send the first message to {group.name}.
                  </p>

                </div>

              )}

            </div>

          </div>

          {messageError && (
            <p
              className="woi-groupchat-error"
              role="alert"
            >
              {messageError}
            </p>
          )}

          {forwardSelection.active ? (

            <ForwardSelectionBar
                onComplete={target => {
                  lookup.close()
                  scrollToBottom()
                  onForwardComplete(target)
                }}
              selection={forwardSelection}
              targets={forwardTargets}
              onForward={onForward}
            />

          ) : (

            <ReplyPreview reply={replyDraft} onVisit={visitOriginal} />

          )}

          {outbox.notice}
          <form
            className="woi-chat-composer"
            data-forwarding={forwardSelection.active || undefined}
            onSubmit={handleSendMessage}
          >

            <ChatMediaControls
                key={group.id}
                disabled={isSending}
                initialCaption={message}

                onSend={async (file, type, caption, album, followup) => {

                  const text = !followup && replyDraft.prefix
                    ? replyDraft.prefix + (
                        caption || ({
                          image: 'Photo',
                          audio: 'Voice message',
                          video: 'Video'
                        })[type]
                      )
                    : caption

                  const ok = await onMediaSend(
                    'group',
                    group.id,
                    file,
                    type,
                    text, { album }
                  )

                  if (ok) {
                    stopTyping()
                    setMessage('')
                    replyDraft.clear()
                    scrollToBottom()
                  }

                  return ok
                }}
              />

              <MessageComposerInput
              placeholder="Type a message..."
              onBlur={stopTyping}
              aria-label="Type a group message"
              value={message}
              maxLength={2000}

              onChange={(e) => {
                typing(e.target.value)
                setMessage(e.target.value)
                setMessageError('')
              }}
            />

            {message.trim() && <ChatSendButton label="Send group message" />}

          </form>

        </div>

      </div>

    </section>
  )
}

export default GroupChatPage