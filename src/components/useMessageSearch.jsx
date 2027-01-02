import { useState } from 'react'
import Icon from './Icon'
import LensField from './LensField'

export default function useMessageSearch(id) {
  const [search, setSearch] = useState(null)
  const active = search && search.id === id
  const term = active ? search.value.trim().toLowerCase() : ''
  const close = () => setSearch(null)
  const control = active ? (
    <LensField className="messageLookup" onClear={() => search.value ? setSearch({ id, value: "" }) : close()}>
      <input autoFocus type="search" aria-label="Search messages" placeholder="Search messages"
        value={search.value} onChange={e => setSearch({ id, value:e.target.value })}
        onKeyDown={e => { if (e.key === 'Escape') close() }} />
    </LensField>
  ) : (
    <button type="button" className="openLookup" aria-label="Search messages"
      onClick={() => setSearch({ id, value:'' })}><Icon name="search" size={18} /></button>
  )
  function filter(messages) {
    if (!term) return messages
    return messages.filter(item => [item.text, item.mediaLabel].some(text => text?.toLowerCase().includes(term)))
  }
  return { control, filter, close }
}
