import { useEffect, useState } from 'react'

import Icon from '../components/Icon'
import qMark from '../assets/brand-small.webp?inline'


import './OverviewPage.css'

function formatCount(value) {
  let count

  if (Array.isArray(value)) {
    count = value.length
  } else if (Number.isInteger(value) && value >= 0) {
    count = value
  } else if (value instanceof Map || value instanceof Set) {
    count = value.size
  } else if (
    Number.isInteger(value?.count) &&
    value.count >= 0
  ) {
    count = value.count
  }

  return count === undefined
    ? '—'
    : String(count).padStart(2, '0')
}

function OverviewPage({
  username,
  approvedFriends = [],
  conversations = {},
  sentRequests = [],
  onNavigate,
}) {

  const conversationCount = Object.values(conversations)
    .filter(
      (history) =>
        Array.isArray(history) && history.length > 0
    ).length


  const stats = [
    {
      position: 'left',
      label: 'Your friends',
      count: approvedFriends,
      icon: 'users',
    },

    {
      position: 'right',
      label: 'Pending requests',
      count: sentRequests,
      icon: 'bell',
    },

    {
      position: 'bottom',
      label: 'Conversations',
      count: conversationCount,
      icon: 'message',
    },
  ]

  const actions = [
    {
      label: 'Find people',
      icon: 'search',
      page: 'Find people',
    },

    {
      label: 'Start chatting',
      icon: 'message',
      page: 'Messages',
    },

    {
      label: 'Explore groups',
      icon: 'users',
      page: 'Groups',
    },
  ]

  const [hour, setHour] = useState(() => new Date().getHours())
  useEffect(() => {
    const sync = () => setHour(new Date().getHours())
    const timer = setInterval(sync, 30000)
    document.addEventListener('visibilitychange', sync)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', sync)
    }
  }, [])
  const greeting = hour < 5 || hour >= 22 ? 'night' :
    hour < 12 ? 'morning' : hour < 17 ? 'afternoon' : 'evening'

  return (
    <section className="walnut">
      <div className="walnut-intro">
        <div className="walnut-brand"><img src={qMark} alt="" /><span>World of Infinity</span></div>
        <h1>Good {greeting},<span className="walnut-name"> {username}.</span></h1>
      </div>
      <div className="walnut-grid">
        {actions.map((action, index) => (
          <button key={action.page} className={`walnut-action walnut-action--${['search', 'chat', 'groups'][index]}`} type="button" onClick={() => onNavigate?.(action.page)}>
            <i aria-hidden="true"><Icon name={action.icon} /></i><span>{action.label}</span>
          </button>
        ))}
        <div className="walnut-stats">
          {stats.map(stat => (
            <div key={stat.label}><strong>{formatCount(stat.count)}</strong><span>{stat.label}</span></div>
          ))}
        </div>
      </div>
      <p className="walnut-credit">Developed by Gaurav Mishra</p>
    </section>
  )
}
export default OverviewPage
