import { useEffect, useRef, useState } from 'react'

import Icon from '../components/Icon'

import infinityLogo from '../assets/infinity-logo.png'
import mirrorGlass from '../assets/overview-mirror-glass.png'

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
  const mapRef = useRef(null)

  const [wires, setWires] = useState({
    width: 1,
    height: 1,
    paths: [],
  })

  useEffect(() => {
    const map = mapRef.current

    if (!map) return

    const logo = map.querySelector('.woi-g-jewel')
    const left = map.querySelector('.woi-g-left')
    const right = map.querySelector('.woi-g-right')
    const bottom = map.querySelector('.woi-g-bottom')

    if (!logo || !left || !right || !bottom) return

    function updateConnections() {
      const container = map.getBoundingClientRect()

      function point(element, x, y) {
        const rect = element.getBoundingClientRect()

        return {
          x:
            rect.left -
            container.left +
            rect.width * x,

          y:
            rect.top -
            container.top +
            rect.height * y,
        }
      }

      const startLeft = point(logo, 0.29, 0.82)
      const startRight = point(logo, 0.71, 0.82)
      const startBottom = point(logo, 0.5, 0.55)

      const endLeft = point(left, 0.96, 0.5)
      const endRight = point(right, 0.04, 0.5)
      const endBottom = point(bottom, 0.5, 0.08)

      const leftDistance = Math.abs(
        startLeft.x - endLeft.x
      )

      const rightDistance = Math.abs(
        startRight.x - endRight.x
      )

      setWires({
        width: Math.max(container.width, 1),
        height: Math.max(container.height, 1),

        paths: [
          {
            key: 'left',
            end: endLeft,

            d: `
              M ${startLeft.x} ${startLeft.y}
              C ${startLeft.x - leftDistance * 0.35}
                ${startLeft.y + 65},
                ${endLeft.x + leftDistance * 0.35}
                ${endLeft.y},
                ${endLeft.x} ${endLeft.y}
            `,
          },

          {
            key: 'right',
            end: endRight,

            d: `
              M ${startRight.x} ${startRight.y}
              C ${startRight.x + rightDistance * 0.35}
                ${startRight.y + 65},
                ${endRight.x - rightDistance * 0.35}
                ${endRight.y},
                ${endRight.x} ${endRight.y}
            `,
          },

          {
            key: 'bottom',
            end: endBottom,

            d: `
              M ${startBottom.x} ${startBottom.y}
              L ${endBottom.x} ${endBottom.y}
            `,
          },
        ],
      })
    }

    const observer = new ResizeObserver(
      updateConnections
    )

    ;[map, logo, left, right, bottom].forEach(
      (element) => observer.observe(element)
    )

    return () => observer.disconnect()
  }, [])

  const conversationCount = Object.values(conversations)
    .filter(
      (history) =>
        Array.isArray(history) && history.length > 0
    ).length

  const delays = {
    left: '0s',
    right: '0.65s',
    bottom: '1.3s',
  }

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

  return (
    <section className="woi-g-overview">

      <h1 className="woi-g-title">
        Hello, {username}.
      </h1>

      <div
        ref={mapRef}
        className={`woi-g-map ${
          wires.paths.length ? 'woi-g-ready' : ''
        }`}
      >
        <svg
          className="woi-g-lines"
          viewBox={`0 0 ${wires.width} ${wires.height}`}
          aria-hidden="true"
        >
          {wires.paths.map((wire) => (
            <g
              key={wire.key}
              style={{
                '--woi-delay': delays[wire.key],
              }}
            >
              <path
                d={wire.d}
                className="woi-g-wire"
              />

              <path
                d={wire.d}
                pathLength="100"
                className="woi-g-halo"
              />

              <path
                d={wire.d}
                pathLength="100"
                className="woi-g-pulse"
              />

              <circle
                cx={wire.end.x}
                cy={wire.end.y}
                r="3"
                className="woi-g-node"
              />
            </g>
          ))}
        </svg>

        <img
          src={infinityLogo}
          className="woi-g-jewel"
          alt="World of Infinity"
        />

        {stats.map((stat) => (
          <div
            key={stat.position}
            className={`woi-g-glass woi-g-stat woi-g-${stat.position}`}
            style={{
              '--woi-delay': delays[stat.position],
            }}
          >
            <img
              src={mirrorGlass}
              className="woi-g-surface"
              alt=""
            />

            <span
              className="woi-g-transfer"
              aria-hidden="true"
            />

            <div className="woi-g-stat-body">

              <div className="woi-g-stat-icon">
                <Icon name={stat.icon} />
              </div>

              <div className="woi-g-stat-text">
                <span>{stat.label}</span>

                <strong>
                  {formatCount(stat.count)}
                </strong>
              </div>

            </div>
          </div>
        ))}

      </div>

      <div className="woi-g-actions">

        {actions.map((action) => (
          <button
            key={action.label}
            type="button"
            className="woi-g-glass woi-g-action"
            onClick={() => onNavigate?.(action.page)}
          >
            <img
              src={mirrorGlass}
              className="woi-g-surface"
              alt=""
            />

            <span className="woi-g-action-main">
              <Icon name={action.icon} />
              <span>{action.label}</span>
            </span>

            <span className="woi-g-action-arrow">
              <Icon name="arrow" />
            </span>
          </button>
        ))}

      </div>

    </section>
  )
}

export default OverviewPage