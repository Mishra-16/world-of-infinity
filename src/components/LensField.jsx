import { useRef } from 'react'
import Icon from './Icon'

export default function LensField({ className = '', onClear, children }) {
  const root = useRef(null)
  const { disabled, value, type } = children.props
  const focus = () => root.current.querySelector('input').focus({ preventScroll: true })
  return (
    <div className={className + ' lensField'} ref={root}>
      <button type="button" className="lensStart" disabled={disabled}
        aria-label={type === 'search' ? children.props['aria-label'] : 'Focus group name'} onClick={focus}>
        <Icon name="search" size={18} />
      </button>
      {children}
      <button type="button" disabled={disabled} className="lensReset directoryClear"
        aria-label={type === 'search' ? 'Clear search' : 'Clear group name'}
        data-visible={Boolean(value)}
        onClick={() => {
          if (value) {
            onClear()
            focus()
          } else {
            if (root.current.contains(document.activeElement)) document.activeElement.blur()
            onClear()
          }
        }}>
        <Icon name="close" size={16} />
      </button>
    </div>
  )
}

export function MemberFilter({ value, onChange, disabled }) {
  return <LensField onClear={() => onChange('')}>
    <input type="search" aria-label="Search members" placeholder="Search members"
      disabled={disabled} value={value} onChange={e => onChange(e.target.value)} />
  </LensField>
}
