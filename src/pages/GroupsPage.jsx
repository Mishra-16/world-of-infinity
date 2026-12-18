import { useState } from 'react'
import Icon from '../components/Icon'

function GroupsPage({
  approvedFriends = [],
  groups = [],
  onCreateGroup,
  onOpenGroup,
}) {
  const [groupName, setGroupName] = useState('')
  const [selectedMembers, setSelectedMembers] = useState([])
  const [showCreateForm, setShowCreateForm] = useState(false)
  const [error, setError] = useState('')
  const [isCreating, setIsCreating] = useState(false)

  // Select or remove a group member
  function handleSelectMember(username) {
    setSelectedMembers((previous) =>
      previous.includes(username)
        ? previous.filter((member) => member !== username)
        : [...previous, username]
    )

    setError('')
  }

// Create a new group
async function handleCreateGroup(e) {
  e.preventDefault()

  if (isCreating) return

  const cleanName = groupName.trim()

  if (cleanName.length < 3 || cleanName.length > 50) {
    setError('Group name must contain 3 to 50 characters.')
    return
  }

  if (
    groups.some(
      (group) =>
        group.name.toLowerCase() === cleanName.toLowerCase()
    )
  ) {
    setError('A group with this name already exists.')
    return
  }

  if (selectedMembers.length === 0) {
    setError('Select at least one approved friend.')
    return
  }

  setIsCreating(true)
  setError('')

  try {
    const success = await onCreateGroup(
      cleanName,
      selectedMembers
    )

    if (!success) {
      setError('Unable to create group. Please try again.')
      return
    }

    setGroupName('')
    setSelectedMembers([])
    setShowCreateForm(false)
  } catch {
    setError('Unable to create group. Please try again.')
  } finally {
    setIsCreating(false)
  }
}

  // Reset group creation form
  function handleCancel() {
    setGroupName('')
    setSelectedMembers([])
    setShowCreateForm(false)
    setError('')
  }

  return (
    <section className="find-people-page">

      <div className="find-people-heading">

        <span className="section-label">
          YOUR COMMUNITIES
        </span>

        <h1>
          Groups
          <span className="cyan-dot">.</span>
        </h1>

        <p>
          Create communities and connect with your friends.
        </p>

      </div>

      {/* GROUP HEADER */}

      <div className="find-people-results-header">

        <h2>Your groups</h2>

        <button
          type="button"
          className="text-button"
          onClick={() => setShowCreateForm(true)}
        >
          <Icon name="plus" size={18} />
          Create group
        </button>

      </div>

      {/* CREATE GROUP FORM */}

      {showCreateForm && (

        <form
          className="group-create-form"
          onSubmit={handleCreateGroup}
        >

          <h2>Create a new group</h2>

          <label htmlFor="group-name">
            Group name
          </label>

          <input
            id="group-name"
            type="text"
            placeholder="Enter group name..."
            value={groupName}
            maxLength={50}
            onChange={(e) => {
              setGroupName(e.target.value)
              setError('')
            }}
          />

          <div className="find-people-results-header">

            <h2>Select members</h2>

            <span>
              {selectedMembers.length} selected
            </span>

          </div>

          {approvedFriends.length > 0 ? (

            <div className="group-members-list">

              {approvedFriends.map((friend) => (

                <label
                  key={friend.username}
                  className="group-member-option"
                >

                  <input
                    type="checkbox"
                    checked={selectedMembers.includes(
                      friend.username
                    )}
                    onChange={() =>
                      handleSelectMember(friend.username)
                    }
                  />

                  <div className="avatar">
                    {friend.displayName.charAt(0)}
                  </div>

                  <div className="conversation-info">

                    <strong>{friend.displayName}</strong>

                    <span>@{friend.username}</span>

                  </div>

                </label>

              ))}

            </div>

          ) : (

            <div className="find-people-empty">

              <Icon name="users" size={28} />

              <h3>No approved friends</h3>

              <p>
                Add approved friends before creating a group.
              </p>

            </div>

          )}

          {error && (
            <p className="group-form-error" role="alert">
              {error}
            </p>
          )}

          <div className="admin-request-actions">

            <button
              type="submit"
              className="admin-approve-button"
              disabled={approvedFriends.length === 0 || isCreating}
            >
              {isCreating ? 'Creating group...' : 'Create group'}
            </button>

            <button
              type="button"
              className="admin-reject-button"
              onClick={handleCancel}
              disabled={isCreating}
            >
              Cancel
            </button>

          </div>

        </form>

      )}

      {/* EXISTING GROUPS */}

      {groups.length > 0 ? (

        <div className="groups-grid">

          {groups.map((group) => (

            <article
              key={group.id}
              className="group-card"
            >

              <div className="group-card-icon">
                <Icon name="users" size={26} />
              </div>

              <h3>{group.name}</h3>

              <span>
                {group.members.length}{' '}
                {group.members.length === 1
                  ? 'member'
                  : 'members'}
              </span>

              <p>Created by @{group.createdBy}</p>

                <button
                    type="button"
                    className="group-open-button"
                    onClick={() => onOpenGroup(group.id)}
                >
                    <Icon name="message" size={18} />
                    Open group
                    <Icon name="arrow" size={16} />
                </button>

            </article>

          ))}

        </div>

      ) : (

        !showCreateForm && (

          <div className="find-people-empty">

            <Icon name="hash" size={36} />

            <h3>No groups yet</h3>

            <p>
              Create your first group and bring your
              friends together.
            </p>

            <button
              type="button"
              className="text-button"
              onClick={() => setShowCreateForm(true)}
            >
              Create your first group
              <Icon name="arrow" size={16} />
            </button>

          </div>

        )

      )}

    </section>
  )
}

export default GroupsPage