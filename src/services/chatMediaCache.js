// Keep recent authenticated attachments only in this tab's memory.
const recent = new Map()
const pending = new Map()
const urls = new WeakMap()
const limit = 40 * 1024 * 1024
const maxEntry = 16 * 1024 * 1024
let bytes = 0
let owner = null

// Cached and mounted consumers share one object URL. Eviction never revokes
// a URL still in use by a player or the photo viewer.
export function retainChatMediaURL(blob) {
  let entry = urls.get(blob)
  if (!entry) {
    entry = { url: URL.createObjectURL(blob), refs: 0 }
    urls.set(blob, entry)
  }
  entry.refs++
  let released = false
  return {
    url: entry.url,
    release() {
      if (released) return
      released = true
      if (--entry.refs === 0) {
        URL.revokeObjectURL(entry.url)
        urls.delete(blob)
      }
    },
  }
}

function drop(key) {
  const entry = recent.get(key)
  bytes -= entry.blob.size
  recent.delete(key)
  entry.resource.release()
}

export function clearChatMedia() {
  for (const job of pending.values()) job.controller.abort()
  pending.clear()
  for (const key of recent.keys()) drop(key)
  owner = null
}

function keyFor(chat, id, type) {
  return JSON.stringify([chat, id, type])
}

export function readChatMedia(userId, chat, id, type) {
  if (owner !== userId || userId == null) return null
  const key = keyFor(chat, id, type)
  const hit = recent.get(key)
  if (!hit) return null
  if (hit.until <= Date.now()) {
    drop(key)
    return null
  }
  recent.delete(key)
  recent.set(key, hit)
  return hit.blob
}

export function loadChatMedia(userId, chat, id, type, signal, request, retry = false) {
  if (signal.aborted) return Promise.reject(new DOMException('Cancelled', 'AbortError'))
  if (owner !== userId) {
    clearChatMedia()
    owner = userId
  }
  if (userId == null || !['image', 'audio', 'video'].includes(type)) {
    return request(chat, id, { signal })
  }
  const key = keyFor(chat, id, type)
  for (const [k, entry] of recent) if (entry.until <= Date.now()) drop(k)
  if (retry && recent.has(key)) drop(key)
  const hit = readChatMedia(userId, chat, id, type)
  if (hit) return Promise.resolve(hit)

  let job = pending.get(key)
  if (!job) {
    const controller = new AbortController()
    job = { controller, users: 0 }
    pending.set(key, job)
    job.promise = Promise.resolve().then(() => {
      if (controller.signal.aborted) throw new DOMException('Cancelled', 'AbortError')
      return request(chat, id, { signal: controller.signal })
    }).then(blob => {
      if (pending.get(key) === job && blob.size > 0 && blob.size <= maxEntry) {
        while (recent.size >= 32 || bytes + blob.size > limit) drop(recent.keys().next().value)
        recent.set(key, {
          blob, resource: retainChatMediaURL(blob), until: Date.now() + 600000,
        })
        bytes += blob.size
      }
      return blob
    }).finally(() => {
      if (pending.get(key) === job) pending.delete(key)
    })
  }
  job.users++
  function release() {
    job.users--
    queueMicrotask(() => {
      if (!job.users && pending.get(key) === job) {
        pending.delete(key)
        job.controller.abort()
      }
    })
  }
  signal.addEventListener('abort', release, { once: true })
  return job.promise.finally(() => signal.removeEventListener('abort', release))
}

// Pick a small number of recent files from already authorized histories.
// Never preload an unknown-size or large attachment over the network.
export function recentMediaCandidates(conversations, groups, activeKind, activeId) {
  const all = []
  for (const [chat, histories] of [['personal', conversations], ['group', groups]]) {
    for (const [id, messages] of Object.entries(histories)) {
      const active = chat === activeKind && String(id) === String(activeId)
      const items = messages.filter(item => !item.hidden && !item.deletedAt &&
        ['image', 'audio', 'video'].includes(item.attachment?.kind) &&
        Number(item.attachment.size) > 0 && Number(item.attachment.size) <= 8 * 1024 * 1024)
      for (const item of items.slice(active ? -6 : -1)) {
        all.push({ chat, id: item.id, type: item.attachment.kind,
          size: Number(item.attachment.size), createdAt: item.createdAt, active })
      }
    }
  }
  all.sort((a, b) => Number(b.active) - Number(a.active) ||
    (Date.parse(b.createdAt) || 0) - (Date.parse(a.createdAt) || 0))
  const selected = []
  let remaining = 16 * 1024 * 1024
  for (const item of all) {
    if (selected.length >= 6) break
    if (item.size > remaining) continue
    remaining -= item.size
    selected.push({ chat: item.chat, id: item.id, type: item.type })
  }
  return selected
}
