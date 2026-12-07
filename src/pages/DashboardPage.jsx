import { useState } from 'react'
import Brand from '../components/Brand'
import Icon from '../components/Icon'
import UserCard from '../components/UserCard'

// Temporary demo users
const demoUsers = [
  { displayName: 'Alex Morgan', username: 'alex_morgan', isOnline: true },
  { displayName: 'John Smith', username: 'john_smith', isOnline: false },
  { displayName: 'Sarah Wilson', username: 'sarah_wilson', isOnline: true },
  { displayName: 'Michael Brown', username: 'michael_brown', isOnline: false },
  { displayName: 'Emma Davis', username: 'emma_davis', isOnline: true },
  { displayName: 'Daniel Cooper', username: 'daniel_cooper', isOnline: false },
]

// Dashboard navigation
const navigation = [
  { label: 'Overview', icon: 'sparkle' },
  { label: 'Messages', icon: 'message' },
  { label: 'Find people', icon: 'search' },
  { label: 'Friends', icon: 'users' },
  { label: 'Groups', icon: 'hash' },
  { label: 'Admin approvals', icon: 'shield' },
]

// Dashboard component
function DashboardPage({ username }) {
  const [activePage, setActivePage] = useState('Overview')
  const [mobileMenu, setMobileMenu] = useState(false)

  // Find People states
  const [searchQuery, setSearchQuery] = useState('')
  const [requestStatuses, setRequestStatuses] = useState({})

  // Search demo users by username
  const filteredUsers = demoUsers.filter((user) =>
    user.username.toLowerCase().includes(searchQuery.trim().toLowerCase())
  )

// Users to whom the current user has sent friend requests
const sentRequests = demoUsers.filter(
  (user) => requestStatuses[user.username] === 'pending'
)

  // Frontend-only friend request demonstration
  function handleAddFriend(targetUsername) {
    setRequestStatuses((previous) => ({
      ...previous,
      [targetUsername]: 'pending',
    }))
  }

  return (
    <main className="dashboard">

      {/* SIDEBAR */}

      <aside className={`sidebar ${mobileMenu ? 'sidebar-open' : ''}`}>

        <div className="sidebar-brand">
          <Brand />

          <button
            className="mobile-close"
            onClick={() => setMobileMenu(false)}
            aria-label="Close menu"
          >
            <Icon name="close" />
          </button>
        </div>

        <div className="sidebar-caption">WORKSPACE</div>

        <nav className="sidebar-navigation">
          {navigation.map((item) => (
            <button
              key={item.label}
              className={`nav-item ${
                activePage === item.label ? 'nav-active' : ''
              }`}
              onClick={() => {
                setActivePage(item.label)
                setMobileMenu(false)
              }}
            >
              <Icon name={item.icon} size={19} />
              <span>{item.label}</span>

              {item.label === 'Admin approvals' && (
                <span className="nav-indicator" />
              )}
            </button>
          ))}
        </nav>

        <div className="sidebar-bottom">

          <button
            className="nav-item"
            onClick={() => setActivePage('Settings')}
          >
            <Icon name="settings" size={19} />
            <span>Settings</span>
          </button>

          <div className="sidebar-profile">
            <div className="avatar">
              {username.charAt(0).toUpperCase()}
            </div>

            <div className="profile-info">
              <strong>{username}</strong>
              <span>Online</span>
            </div>

            <span className="online-dot" />
          </div>

        </div>
      </aside>

      {/* MOBILE SIDEBAR OVERLAY */}

      {mobileMenu && (
        <button
          className="sidebar-overlay"
          onClick={() => setMobileMenu(false)}
          aria-label="Close navigation"
        />
      )}

      {/* MAIN DASHBOARD AREA */}

      <section className="dashboard-main">

        <header className="dashboard-header">

          <div className="header-left">

            <button
              className="mobile-menu-button"
              onClick={() => setMobileMenu(true)}
              aria-label="Open navigation"
            >
              <Icon name="menu" size={23} />
            </button>

            <div>
              <span className="header-eyebrow">
                YOUR PERSONAL SPACE
              </span>

              <h2>{activePage}</h2>
            </div>

          </div>

          <div className="header-actions">

            <button className="icon-button" aria-label="Notifications">
              <Icon name="bell" />
              <span className="notification-dot" />
            </button>

            <div className="header-avatar">
              {username.charAt(0).toUpperCase()}
            </div>

          </div>

        </header>

        <div className="dashboard-content">

          {/* FIND PEOPLE PAGE */}

          {activePage === 'Find people' ? (

            <section className="find-people-page">

              <div className="find-people-heading">
                <span className="section-label">
                  DISCOVER NEW CONNECTIONS
                </span>

                <h1>
                  Find your people
                  <span className="cyan-dot">.</span>
                </h1>

                <p>
                  Search for people using their unique usernames
                  and start building new connections.
                </p>
              </div>

              {/* USERNAME SEARCH */}

              <div className="find-people-search">
                <Icon name="search" size={21} />

                <input
                  type="search"
                  placeholder="Search by username..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  aria-label="Search users by username"
                />

                {searchQuery && (
                  <button
                    type="button"
                    className="find-people-clear"
                    onClick={() => setSearchQuery('')}
                  >
                    Clear
                  </button>
                )}
              </div>

              
                {/* SEARCH RESULTS */}

                {searchQuery.trim() ? (
                <>
                    <div className="find-people-results-header">
                    <h2>Search results</h2>

                    <span>
                        {filteredUsers.length}{' '}
                        {filteredUsers.length === 1 ? 'user' : 'users'}
                    </span>
                    </div>

                    {filteredUsers.length > 0 ? (
                    <div className="user-results-grid">
                        {filteredUsers.map((user) => (
                        <UserCard
                            key={user.username}
                            displayName={user.displayName}
                            username={user.username}
                            isOnline={user.isOnline}
                            requestStatus={
                            requestStatuses[user.username] || 'none'
                            }
                            onAddFriend={handleAddFriend}
                        />
                        ))}
                    </div>
                    ) : (
                    <div className="find-people-empty">
                        <Icon name="search" size={30} />
                        <h3>No users found</h3>
                        <p>
                        We couldn't find a matching username.
                        Try searching for another user.
                        </p>
                    </div>
                    )}
                </>
                ) : (
                <div className="find-people-empty">
                    <Icon name="users" size={30} />
                    <h3>Discover new connections</h3>
                    <p>
                    Search using a username to find people
                    and start building new connections.
                    </p>
                </div>
                )}

            </section>

                    ) : activePage === 'Friends' ? (

            /* FRIENDS PAGE */

            <section className="find-people-page">

              <div className="find-people-heading">
                <span className="section-label">
                  YOUR CONNECTIONS
                </span>

                <h1>
                  Friends
                  <span className="cyan-dot">.</span>
                </h1>

                <p>
                  View the friend requests you have sent.
                  Your connections start here.
                </p>
              </div>

              <div className="find-people-results-header">
                <h2>Sent requests</h2>

                <span>
                  {sentRequests.length}{' '}
                  {sentRequests.length === 1 ? 'request' : 'requests'}
                </span>
              </div>

              {sentRequests.length > 0 ? (

                <div className="user-results-grid">

                  {sentRequests.map((user) => (
                    <UserCard
                      key={user.username}
                      displayName={user.displayName}
                      username={user.username}
                      isOnline={user.isOnline}
                      requestStatus="pending"
                    />
                  ))}

                </div>

              ) : (

                <div className="find-people-empty">
                  <Icon name="users" size={30} />

                  <h3>No sent requests yet</h3>

                  <p>
                    You haven't sent any friend requests.
                    Visit Find People to discover new connections.
                  </p>

                  <button
                    className="text-button"
                    onClick={() => setActivePage('Find people')}
                  >
                    Find people
                    <Icon name="arrow" size={16} />
                  </button>
                </div>

              )}

            </section>

          ) : (

            /* EXISTING OVERVIEW CONTENT */

            <>

              <section className="dashboard-greeting">

                <div>
                  <span className="section-label">
                    YOUR UNIVERSE, YOUR RULES
                  </span>

                  <h1>
                    Hello, {username}
                    <span className="cyan-dot">.</span>
                  </h1>

                  <p>
                    Every connection begins with a conversation.
                    <br />
                    What would you like to explore today?
                  </p>
                </div>

                <div className="greeting-decoration">
                  <Icon name="infinity" size={76} />
                </div>

              </section>

              <section className="dashboard-stats">

                <div className="stat-card">
                  <span className="stat-icon">
                    <Icon name="users" />
                  </span>

                  <span className="stat-label">YOUR FRIENDS</span>
                  <strong>00</strong>
                  <span className="stat-description">Connections</span>
                </div>

                <div className="stat-card">
                  <span className="stat-icon">
                    <Icon name="message" />
                  </span>

                  <span className="stat-label">CONVERSATIONS</span>
                  <strong>00</strong>
                  <span className="stat-description">Active chats</span>
                </div>

                <div className="stat-card">
                  <span className="stat-icon">
                    <Icon name="bell" />
                  </span>

                  <span className="stat-label">PENDING REQUESTS</span>
                  <strong>00</strong>
                  <span className="stat-description">Awaiting approval</span>
                </div>

              </section>

              <section className="dashboard-section">

                <div className="section-heading">
                  <div>
                    <span className="section-label">GET STARTED</span>
                    <h2>Explore your world</h2>
                  </div>
                </div>

                <div className="quick-actions">

                  <button
                    className="action-card"
                    onClick={() => setActivePage('Find people')}
                  >
                    <span className="action-icon">
                      <Icon name="search" size={24} />
                    </span>

                    <strong>Find people</strong>
                    <span>Discover users by username.</span>
                    <Icon name="arrow" size={19} />
                  </button>

                  <button
                    className="action-card"
                    onClick={() => setActivePage('Messages')}
                  >
                    <span className="action-icon">
                      <Icon name="message" size={24} />
                    </span>

                    <strong>Start chatting</strong>
                    <span>Make your first conversation.</span>
                    <Icon name="arrow" size={19} />
                  </button>

                  <button
                    className="action-card"
                    onClick={() => setActivePage('Groups')}
                  >
                    <span className="action-icon">
                      <Icon name="users" size={24} />
                    </span>

                    <strong>Explore groups</strong>
                    <span>Connect with more people.</span>
                    <Icon name="arrow" size={19} />
                  </button>

                </div>
              </section>

              <section className="dashboard-bottom">

                <div className="empty-card">
                  <span className="empty-icon">
                    <Icon name="message" size={28} />
                  </span>

                  <h3>Your conversations start here.</h3>

                  <p>
                    Your chat space is ready. Find someone and start
                    building your connections.
                  </p>

                  <button
                    className="text-button"
                    onClick={() => setActivePage('Find people')}
                  >
                    Find your first connection
                    <Icon name="arrow" size={16} />
                  </button>
                </div>

                <div className="welcome-mini-card">
                  <Icon name="infinity" size={34} />

                  <span className="section-label">
                    WORLD OF INFINITY
                  </span>

                  <h3>
                    One universe.
                    <br />
                    Infinite possibilities.
                  </h3>

                  <p>Your space for meaningful connections.</p>
                </div>

              </section>

            </>

          )}

          <footer className="dashboard-footer">
            <span>© 2026 WORLD OF INFINITY</span>
            <span>MADE FOR CONNECTIONS</span>
          </footer>

        </div>

      </section>

    </main>
  )
}

export default DashboardPage
