import LensField, { MemberFilter } from '../components/LensField'
import { filterMembers } from '../components/filterMembers'
import { useState, useEffect } from 'react'
import Icon from '../components/Icon'
import './GroupsPage.css'
import AvatarContent from '../components/AvatarContent'

function getInitials(name = '') {
  const words = String(name)
    .trim()
    .split(/[\s_-]+/)
    .filter(Boolean)

  if (!words.length) return '?'

  if (words.length === 1) {
    return words[0].slice(0, 2).toUpperCase()
  }

  return words
    .slice(0, 2)
    .map((word) => word[0])
    .join('')
    .toUpperCase()
}

function GroupAvatar({ name, large = false, user }) {
  return (
    <span
      className={`woi-group-avatar ${
        large ? 'woi-group-avatar--large' : ''
      }`}
      aria-hidden="true"
      style={{ position: 'relative' }}
    >
      <AvatarContent
        user={user}
        fallback={getInitials(name)}
      />
    </span>
  )
}

function GroupsPage({
  approvedFriends = [],
  groups = [],
  onCreateGroup,
  onOpenGroup, userId,
  onPreview,
}) {
  const saved = history.state?.groupView
  const [previewGroupId, setPreviewGroupId] = useState(() => saved?.userId === userId ? saved?.id ?? null : null)
  const draft = saved?.userId === userId && saved.creating ? saved : null
  const [memberQuery, setMemberQuery] = useState('')
  const [groupName, setGroupName] = useState(draft?.name ?? '')
  const [selectedMembers, setSelectedMembers] = useState(draft?.members ?? [])
  const [showCreateForm, setShowCreateForm] = useState(() => saved?.userId === userId && saved?.creating === true)
  useEffect(() => {
    try {
      const groupView = { userId, id:previewGroupId, creating:showCreateForm, name:groupName, members:selectedMembers }
      history.replaceState({...history.state, groupView}, '')
    } catch { /* The form remains usable if history writes are restricted. */ }
  }, [userId, previewGroupId, showCreateForm, groupName, selectedMembers])
  const [error, setError] = useState('')
  const [isCreating, setIsCreating] = useState(false)

  const selectedGroup =
  groups.find((group) => group.id === previewGroupId) ||
  null

  // Member details contain permanent user IDs
  const members = selectedGroup?.memberDetails || []

  function handleSelectMember(memberId) {
    setSelectedMembers((previous) =>
      previous.includes(memberId)
        ? previous.filter((id) => id !== memberId)
        : [...previous, memberId]
    )

    setError('')
  }

  function handleSelectGroup(groupId) {
    setPreviewGroupId(groupId)
    setShowCreateForm(false)
  }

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

    // Validate selected members using permanent IDs
    const validMembers = selectedMembers.filter((memberId) =>
      approvedFriends.some(
        (friend) => friend.id === memberId
      )
    )

    if (!validMembers.length) {
      setError('Select at least one approved friend.')
      return
    }

    setIsCreating(true)
    setError('')

    try {
      const success = await onCreateGroup(
        cleanName,
        validMembers
      )

      if (!success) {
        setError('Unable to create group. Please try again.')
        return
      }

      setMemberQuery('')
      setGroupName('')
      setSelectedMembers([])
      setShowCreateForm(false)
      setPreviewGroupId(null)
    } catch {
      setError('Unable to create group. Please try again.')
    } finally {
      setIsCreating(false)
    }
  }

  function handleCancel() {
    setMemberQuery('')
    setGroupName('')
    setSelectedMembers([])
    setShowCreateForm(false)
    setError('')
  }

  return (
    <section className="woi-groups-page">

      <header className="woi-groups-heading">

        <h1>Groups</h1>

        <button
          type="button"
          className="woi-group-glass-button"
          aria-expanded={showCreateForm}
          onClick={() => setShowCreateForm(true)}
          disabled={isCreating}
        >
          <Icon name="users" size={21} />
          <span>Create group</span>
        </button>

      </header>

      <div className="woi-groups-layout">

        <aside
          className="woi-group-panel woi-group-list-panel"
          aria-label="Your groups"
        >

          {groups.length > 0 ? (

            <div className="woi-group-list">

              {groups.map((group) => {
                const active =
                  !showCreateForm &&
                  selectedGroup?.id === group.id

                return (
                  <button
                    type="button"
                    key={group.id}
                onPointerEnter={e => { if (e.pointerType === 'mouse') onPreview?.('group', group.id) }}
                onFocus={() => onPreview?.('group', group.id)}
                    className={`woi-group-row ${
                      active ? 'is-selected' : ''
                    }`}
                    aria-pressed={active}
                    disabled={isCreating}
                    onClick={() =>
                      handleSelectGroup(group.id)
                    }
                  >

                    <GroupAvatar name={group.name} />

                    <span className="woi-group-row-info">

                      <strong>{group.name}</strong>

                      <small>
                        {group.members.length}{' '}
                        {group.members.length === 1
                          ? 'member'
                          : 'members'}
                      </small>

                    </span>

                    <span
                      className="woi-group-chevron"
                      aria-hidden="true"
                    />

                  </button>
                )
              })}

            </div>

          ) : (

            <div className="woi-group-empty">

              <Icon name="users" size={32} />

              <h3>No groups yet</h3>

              <p>Your groups will appear here.</p>

            </div>

          )}

        </aside>

        <section className="woi-group-panel woi-group-detail">

          {showCreateForm ? (

            <form
              className="woi-group-create-form"
              onSubmit={handleCreateGroup}
            >

              <h2>Create group</h2>

              <label htmlFor="woi-group-name">
                Group name
              </label>

              <LensField className="groupNameField" onClear={() => { setGroupName(''); setError('') }}>
                <input
                  id="woi-group-name"
                  className="woi-group-name-input"
                  type="text"
                  placeholder="Enter group name..."
                  value={groupName}
                  maxLength={50}
                  disabled={isCreating}
                  onChange={(e) => {
                    setGroupName(e.target.value)
                    setError('')
                  }}
                />
              </LensField>
              <div className="woi-group-form-heading">

                <h3>Select members</h3>

                <span>
                  {selectedMembers.length} selected
                </span>

              </div>

              {approvedFriends.length > 0 ? (

                <>
                <MemberFilter value={memberQuery} onChange={setMemberQuery} disabled={isCreating} />
                <div className="woi-group-create-members">

                  {filterMembers(approvedFriends, memberQuery).map((friend) => (

                    <label
                      key={friend.id}
                      className={`woi-group-member-option ${
                        selectedMembers.includes(friend.id)
                          ? 'is-checked'
                          : ''
                      }`}
                    >

                      <input
                        type="checkbox"
                        checked={selectedMembers.includes(
                          friend.id
                        )}
                        disabled={isCreating}
                        onChange={() =>
                          handleSelectMember(friend.id)
                        }
                      />

                      <GroupAvatar
                        user={friend}
                        name={friend.displayName || friend.username}
                      />

                      <span className="woi-group-row-info">

                        <strong>
                          {friend.displayName || friend.username}
                        </strong>

                        <small>@{friend.username}</small>

                      </span>

                    </label>

                  ))}

                </div>
                </>

              ) : (

                <div className="woi-group-empty">
                  <Icon name="users" size={30} />

                  <p>
                    Add approved friends before creating a group.
                  </p>
                </div>

              )}

              {error && (
                <p
                  className="woi-group-form-error"
                  role="alert"
                >
                  {error}
                </p>
              )}

              <div className="woi-group-form-actions">

                <button
                  type="submit"
                  className="woi-group-glass-button woi-group-primary"
                  disabled={
                    approvedFriends.length === 0 || isCreating
                  }
                >
                  {isCreating ? 'Creating...' : 'Create group'}
                </button>

                <button data-dismiss=""
                  type="button"
                  className="woi-group-glass-button"
                  onClick={handleCancel}
                  disabled={isCreating}
                >
                  Cancel
                </button>

              </div>

            </form>

          ) : selectedGroup ? (

            <>

              <header className="woi-group-detail-header">

                <GroupAvatar
                  name={selectedGroup.name}
                  large
                />

                <div className="woi-group-detail-title">

                  <h2>{selectedGroup.name}</h2>

                  <p>
                    Created by @{selectedGroup.createdBy}
                  </p>

                </div>

                <button
                  type="button"
                  className="woi-group-glass-button"
                  onClick={() =>
                    onOpenGroup(selectedGroup.id)
                  }
                >
                  <Icon name="message" size={21} />

                  <span>Open chat</span>
                </button>

              </header>

              <div className="woi-group-divider" />

              <h3 className="woi-group-members-heading">
                Members ({members.length})
              </h3>

              <div className="woi-group-members-grid">

                {members.map((member) => (

                  <div
                    key={member.id}
                    className="woi-group-member"
                  >

                    <GroupAvatar
                      user={member}
                      name={member.displayName || member.username}
                    />

                    <strong>
                      {member.displayName || member.username}
                    </strong>

                  </div>

                ))}

              </div>

            </>

          ) : (

            <div className="woi-group-empty woi-group-discovery">

              <Icon name="users" size={42} />

              <h2>Discover groups</h2>

              <p>
                {groups.length
                  ? 'Select an existing group to view its members and start chatting, or create a new group using the button above.'
                  : 'Create a group using the button above and bring your friends together in one conversation.'}
              </p>

            </div>

          )}

        </section>

      </div>

    </section>
  )
}

export default GroupsPage