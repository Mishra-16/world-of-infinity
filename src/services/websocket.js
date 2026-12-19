import { getSession } from './session'
import { authAPI } from './api'

const WS_URL = import.meta.env.VITE_API_BASE_URL
  .replace(/^http/, 'ws')
  .replace(/\/api\/?$/, '/ws/chat/')

export function connectChatSocket({
  onEvent,
  onStatus,
}) {
  let socket = null
  let reconnectTimer = null
  let stopped = false
  let reconnectAttempts = 0
  let authenticated = false

  async function connect() {
    if (stopped) return

    const session = getSession()

    if (!session?.access) return

    onStatus?.('connecting')

    try {
      await authAPI.getCurrentUser()

      if (stopped) return

      const latestSession = getSession()

      if (!latestSession?.access) return

      socket = new WebSocket(WS_URL)

      socket.onopen = () => {
        socket.send(JSON.stringify({
          type: 'authenticate',
          token: latestSession.access,
        }))
      }

      socket.onmessage = (event) => {
        if (stopped) return

        let data

        try {
          data = JSON.parse(event.data)
        } catch {
          return
        }

        if (data.type === 'authenticated') {
          authenticated = true

        reconnectAttempts = 0
        onStatus?.('connected')
        }

        onEvent?.(data)
      }

      socket.onclose = () => {
        authenticated = false
        socket = null

        if (stopped) return

        onStatus?.('disconnected')
        scheduleReconnect()
      }

      socket.onerror = () => {
        if (!stopped) {
          onStatus?.('disconnected')
        }
      }
    } catch {
      if (!stopped) {
        onStatus?.('disconnected')
        scheduleReconnect()
      }
    }
  }

  function scheduleReconnect() {
    if (stopped || !getSession()?.access) return

    clearTimeout(reconnectTimer)

    const delay = Math.min(
      1000 * 2 ** reconnectAttempts,
      30000
    )

    reconnectAttempts += 1

    reconnectTimer = setTimeout(connect, delay)
  }

    function send(payload) {
    if (
      stopped ||
      !authenticated ||
      socket?.readyState !== WebSocket.OPEN
    ) {
      return false
    }

    try {
      socket.send(JSON.stringify(payload))
      return true
    } catch {
      return false
    }
  }

  connect()

  function disconnect() {
    stopped = true
    authenticated = false

    clearTimeout(reconnectTimer)

    if (socket) {
      socket.onopen = null
      socket.onmessage = null
      socket.onclose = null
      socket.onerror = null

      socket.close()
      socket = null
    }
  }

  disconnect.send = send

  return disconnect
}
