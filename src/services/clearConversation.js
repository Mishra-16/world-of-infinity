import { apiRequest } from './api'

export async function clearConversation(kind, id) {
  if (!['personal', 'group'].includes(kind) || !/^[1-9][0-9]*$/.test(String(id)))
    throw new Error('Invalid conversation.')
  const section = kind === 'group' ? 'groups' : 'personal'
  const result = await apiRequest('/messaging/' + section + '/' + id + '/clear/', {
    method: 'POST',
    body: {},
  })
  if (!Array.isArray(result?.messages))
    throw new Error('Unable to confirm the clear action. Reload this conversation.')
  return result.messages
}

// Retain hidden records and their versions so delayed responses cannot
// restore content that the user has just removed from their own view.
export function applyClearedHistory(history, rows) {
  const cleared = new Map(rows.map(row => [String(row.id), row]))
  function hide(item, row) {
    return {
      ...item,
      hidden: true,
      text: '',
      attachment: null,
      mediaLabel: '',
      reactions: [],
      version: Math.max(Number(item.version || 0), Number(row.action_version || 0)),
    }
  }
  const updated = history.map(item => {
    const row = cleared.get(String(item.id))
    if (!row) return item
    cleared.delete(String(item.id))
    return hide(item, row)
  })
  for (const row of cleared.values()) {
    updated.push(hide({ id: row.id, createdAt: null }, row))
  }
  return updated
}
