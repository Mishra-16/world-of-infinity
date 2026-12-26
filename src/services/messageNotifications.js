const seenMessages = new Set()

let audioContext = null

function storageKey(userId) {
  return `infinity:notifications:${userId}`
}

export function getMessagePreferences(userId) {
  try {
    const data = JSON.parse(
      localStorage.getItem(storageKey(userId)) || '{}'
    )

    return {
      notificationsEnabled:
        data.notificationsEnabled !== false,

      soundEnabled:
        data.soundEnabled === true,
    }
  } catch {
    return {
      notificationsEnabled: true,
      soundEnabled: false,
    }
  }
}

export function saveMessagePreferences(userId, preferences) {
  try {
    localStorage.setItem(
      storageKey(userId),
      JSON.stringify(preferences)
    )

    return true
  } catch {
    return false
  }
}

export async function unlockMessageSound() {
  try {
    const AudioContextClass =
      window.AudioContext || window.webkitAudioContext

    if (!AudioContextClass) return false

    if (!audioContext || audioContext.state === 'closed') {
      audioContext = new AudioContextClass()
    }

    if (audioContext.state === 'suspended') {
      await audioContext.resume()
    }

    return audioContext.state === 'running'
  } catch {
    return false
  }
}

export function playMessageSound() {
  if (!audioContext || audioContext.state !== 'running') {
    return
  }

  try {
    const oscillator = audioContext.createOscillator()
    const gain = audioContext.createGain()
    const now = audioContext.currentTime

    oscillator.type = 'sine'

    oscillator.frequency.setValueAtTime(660, now)

    oscillator.frequency.setValueAtTime(
      880,
      now + 0.12
    )

    gain.gain.setValueAtTime(0.001, now)

    gain.gain.exponentialRampToValueAtTime(
      0.08,
      now + 0.02
    )

    gain.gain.exponentialRampToValueAtTime(
      0.001,
      now + 0.3
    )

    oscillator.connect(gain)
    gain.connect(audioContext.destination)

    oscillator.onended = () => {
      oscillator.disconnect()
      gain.disconnect()
    }

    oscillator.start(now)
    oscillator.stop(now + 0.32)
  } catch {
    // Sound must not interrupt messaging.
  }
}

export function notifyIncomingMessage(userId, kind, message) {
  if (
    !Number.isInteger(userId) ||
    !Number.isInteger(message?.id) ||
    !Number.isInteger(message?.sender?.id) ||
    message.sender.id === userId
  ) {
    return
  }

  if (
    kind === 'personal' &&
    message.receiver?.id !== userId
  ) {
    return
  }

  const key = `${userId}:${kind}:${message.id}`

  if (seenMessages.has(key)) return

  seenMessages.add(key)

  if (seenMessages.size > 500) {
    seenMessages.delete(
      seenMessages.values().next().value
    )
  }

  const sender =
    message.sender.display_name ||
    message.sender.username ||
    'Someone'

  window.dispatchEvent(
    new CustomEvent('infinity:message-notification', {
      detail: {
        userId,
        title:
          kind === 'group'
            ? 'New group message'
            : 'New message',
        sender,
      },
    })
  )
}