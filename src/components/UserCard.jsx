import Icon from './Icon'

function UserCard({
  userId,
  displayName,
  username,
  avatarUrl = '',
  isOnline = null,
  requestStatus = 'none',
  onAddFriend,
}) {
  const initial =
    displayName?.charAt(0)?.toUpperCase() || '?'

  const isPending = requestStatus === 'pending'
  const isFriend = requestStatus === 'accepted'

  function handleAddFriend() {
    if (!isPending && !isFriend) {
      onAddFriend?.(userId)
    }
  }

  return (
    <article className="user-card">

      <div className="user-avatar">
        {avatarUrl ? (
          <img
            src={avatarUrl}
            alt={`${displayName}'s avatar`}
          />
        ) : (
          <span>{initial}</span>
        )}
      </div>

      <div className="user-info">

        <h3 className="user-display-name">
          {displayName}
        </h3>

        <span className="user-username">
          @{username}
        </span>

        <span className={`user-status ${
          isOnline === true ? 'online' : 'offline'
        }`}>
          <span className="status-dot" />

          {isOnline === true
            ? 'Online'
            : isOnline === false
              ? 'Offline'
              : 'Status unavailable'}
        </span>

      </div>

      <button
        type="button"
        className={`add-friend-button ${
          isPending ? 'request-pending' : ''
        } ${isFriend ? 'already-friends' : ''}`}
        onClick={handleAddFriend}
        disabled={isPending || isFriend}
      >
        {isPending ? (

          <>
            <Icon name="bell" size={16} />
            Pending
          </>

        ) : isFriend ? (

          <>
            <Icon name="users" size={16} />
            Friends
          </>

        ) : (

          <>
            <Icon name="plus" size={16} />
            Add Friend
          </>

        )}
      </button>

    </article>
  )
}

export default UserCard