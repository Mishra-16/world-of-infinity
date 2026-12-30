import Icon from '../components/Icon'
import glassCard from '../assets/friends-glass-card.png'
import glassPanel from '../assets/friends-glass-panel.png'
import './FriendsPage.css'
import AvatarContent from '../components/AvatarContent'

function Avatar({ user }) {
  const name = user.displayName || user.username || '?'

  const initials = name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part.charAt(0).toUpperCase())
    .join('')

  return (
    <div
      className="woi-friends-avatar"
      aria-hidden="true"
      style={{ position: 'relative' }}
    >
      <AvatarContent
        user={user}
        fallback={initials || '?'}
      />
    </div>
  )
}

function Presence({ isOnline }) {
  const status =
    isOnline === true
      ? 'online'
      : isOnline === false
        ? 'offline'
        : 'unknown'

  const label =
    status === 'online'
      ? 'Online'
      : status === 'offline'
        ? 'Offline'
        : 'Status unavailable'

  return (
    <span className="woi-friends-presence">
      <span className={`woi-friends-dot ${status}`} />

      {label}
    </span>
  )
}

function FriendCard({
  user,
  requestStatus,
  friendshipBusy,
  onStartChat,
  onAddFriend,
}) {
  const isFriend = requestStatus === 'accepted'
  const isPending = requestStatus === 'pending'

  return (
    <article className={isFriend ? 'woi-friends-card is-friend' : 'woi-friends-card'}>

      <img
        className="woi-friends-surface"
        src={glassCard}
        alt=""
      />

      <Avatar user={user} />

      <div className="woi-friends-user-info">

        <strong>
          {user.displayName || user.username}
        </strong>

        {user.displayName &&
          user.displayName !== user.username && (
            <small>@{user.username}</small>
          )}

        <Presence isOnline={user.isOnline} />

      </div>

      <div className="woi-friends-card-action">

        {isFriend ? (
          <StartChatButton onClick={() => onStartChat(user.id)} />

        ) : (

          <button
            type="button"
            className="woi-friends-button"
            disabled={isPending || friendshipBusy}
            onClick={() => onAddFriend(user.id)}
          >
            <span>
              {isPending ? 'Pending' : 'Add friend'}
            </span>
          </button>
        )}

      </div>

    </article>
  )
}

function FriendsPage({
  userId,
  approvedFriends = [],
  sentRequests = [],

  searchQuery = '',
  onSearchChange,
  searchUsers = [],
  searchLoading = false,
  searchError = '',

  requestStatuses = {},
  friendshipBusy = false,

  onAddFriend,
  onStartChat,
}) {
  const isSearching = Boolean(searchQuery.trim().replace(/^@+/, '').trim())

  const matchingUsers = searchUsers.filter(
    (user) => user.id !== userId
  )

  const displayedUsers = isSearching
    ? matchingUsers
    : approvedFriends

  return (
    <section className="woi-friends-page">

      <header className="woi-friends-heading">
        <Icon name="users" size={36} />

        <h1>Friends</h1>
      </header>

      <div className="woi-friends-layout">

        <div className="woi-friends-directory">

          <div className="woi-friends-search">
            <Icon name="search" size={23} />

            <input
              type="search"
              spellCheck={false} autoCapitalize="none"
              placeholder="Find people..."
              aria-label="Search users by username"
              value={searchQuery}
              onChange={(e) =>
                onSearchChange(e.target.value)
              }
            />

            {searchQuery.length > 0 && (
              <button
                type="button"
                className="woi-search-clear directoryClear"
                aria-label="Clear search"
                onClick={event => {
                  event.currentTarget.parentElement.querySelector('input')?.focus()
                  onSearchChange('')
                }}
              >
                <Icon name="close" size={17} />
              </button>
            )}
          </div>

          <div className="woi-friends-list-header" aria-live="polite">
            <h2>
              {isSearching
                ? searchLoading || searchError ? 'Search results'
                  : `Showing ${displayedUsers.length} ${displayedUsers.length === 1 ? 'user' : 'users'}`
                : `Friends (${approvedFriends.length})`}
            </h2>
          </div>

          {isSearching && searchLoading ? (

            <div
              className="directoryNotice"
              role="status"
            >
              Searching...
            </div>

          ) : isSearching && searchError ? (

            <div
              className="directoryNotice"
              role="alert"
            >
              {searchError}
            </div>

          ) : displayedUsers.length > 0 ? (

            <div className="woi-friends-card-grid">

              {displayedUsers.map((user) => (
                <FriendCard
                  key={user.id}
                  user={user}
                  requestStatus={
                    isSearching
                      ? requestStatuses[user.id] || 'none'
                      : 'accepted'
                  }
                  friendshipBusy={friendshipBusy}
                  onStartChat={onStartChat}
                  onAddFriend={onAddFriend}
                />
              ))}

            </div>

          ) : (

            <div className={isSearching ? "directoryNotice" : "woi-friends-empty"}>
              <Icon name="users" size={30} />

              <h3>
                {isSearching
                  ? 'No matching usernames'
                  : 'No approved friends yet'}
              </h3>

              <p>
                {isSearching
                  ? 'Check the spelling or try another username.'
                  : 'Search for people and send a friend request.'}
              </p>
            </div>

          )}

        </div>

        <aside className="woi-friends-pending">

          <img
            className="woi-friends-surface"
            src={glassPanel}
            alt=""
          />

          <div className="woi-friends-pending-content">

            <header className="woi-friends-pending-heading">
              <Icon name="bell" size={27} />

              <h2>
                Pending requests ({sentRequests.length})
              </h2>
            </header>

            {sentRequests.length > 0 ? (

              <div className="woi-friends-pending-list">

                {sentRequests.map((user) => (
                  <article
                    key={user.id}
                    className="woi-friends-pending-card"
                  >
                    <Avatar user={user} />

                    <div className="woi-friends-user-info">
                      <strong>
                        {user.displayName || user.username}
                      </strong>

                      <span className="woi-friends-pending-status">
                        Awaiting approval
                      </span>
                    </div>
                  </article>
                ))}

              </div>

            ) : (

              <div className="woi-friends-pending-empty">
                <Icon name="bell" size={28} />

                <p>No pending requests</p>
              </div>

            )}

          </div>
        </aside>

      </div>

    </section>
  )
}

export default FriendsPage
function StartChatButton({ onClick }) {
  return <button type="button" className="woi-friends-button" onClick={onClick}>
    <Icon name="message" size={18} />
    <span>Start chat</span>
  </button>
}
