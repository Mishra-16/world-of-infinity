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
        data.soundEnabled !== false,
    }
  } catch {
    return {
      notificationsEnabled: true,
      soundEnabled: true,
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

    if (audioContext.state !== 'running') {
      await Promise.race([audioContext.resume(), new Promise(resolve => setTimeout(resolve, 450))])
    }
    if (audioContext.state === 'running' && !audioContext.__primed) {
      const source = audioContext.createBufferSource()
      source.buffer = audioContext.createBuffer(1, 1, audioContext.sampleRate)
      source.connect(audioContext.destination)
      source.start()
      audioContext.__primed = true
    }

    return audioContext.state === 'running'
  } catch {
    return false
  }
}

// Generate a soft two-part droplet sound locally. The WAV also works in browsers
// where a suspended Web Audio context cannot resume after a tab switch.
let wavURL
function wave() {
  if (wavURL) return wavURL
  const rate = 24000
  const count = 21600
  const bytes = new ArrayBuffer(44 + count * 2)
  const view = new DataView(bytes)
  const tag = (offset, value) => [...value].forEach((c,i)=>view.setUint8(offset+i,c.charCodeAt(0)))
  const u32 = (at,n) => view.setUint32(at,n,true)
  const u16 = (at,n) => view.setUint16(at,n,true)
  tag(0,'RIFF'); u32(4,36+count*2); tag(8,'WAVE'); tag(12,'fmt ')
  u32(16,16); u16(20,1); u16(22,1); u32(24,rate); u32(28,rate*2)
  u16(32,2); u16(34,16); tag(36,'data'); u32(40,count*2)
  for(let i=0;i<count;i++){
    const t=i/rate
    // A low rounded tap with a quieter, delayed glass overtone.
    const drop = (age, hz) => {
      if (age <= 0) return 0
      const phase = 2 * Math.PI * (hz * age - 1.1 * Math.exp(-age * 65))
      const attack = 1 - Math.exp(-age * 360)
      return attack * Math.exp(-age * 8) * (
        Math.sin(phase) + .16 * Math.sin(phase * 2.015) * Math.exp(-age * 18)
      )
    }
    const sample = (.84 * drop(t, 740) + .56 * drop(t - .095, 1110)) *
      Math.min(1, (.9 - t) * 40)
    view.setInt16(44+i*2,Math.round(sample*18500),true)
  }
  wavURL=URL.createObjectURL(new Blob([bytes],{type:'audio/wav'}))
  return wavURL
}

let player
let tone
export async function playMessageSound(allowed = () => true) {
  if (!allowed()) return false
  try {
    if (!await unlockMessageSound()) throw new Error('Audio unavailable')
    if (!allowed()) return false
    const ctx = audioContext
    tone ??= fetch(wave()).then(r => r.arrayBuffer()).then(raw => ctx.decodeAudioData(raw))
      .catch(error => { tone = undefined; throw error })
    const buffer = await tone
    if (!allowed() || ctx.state !== 'running') return false
    const source = ctx.createBufferSource()
    source.buffer = buffer
    source.connect(ctx.destination)
    source.onended = () => source.disconnect()
    source.start()
    return true
  } catch {
    if (!allowed()) return false
    try {
      if (!player) player = new Audio(wave())
      player.currentTime = 0
      await player.play()
      return true
    } catch { return false }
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