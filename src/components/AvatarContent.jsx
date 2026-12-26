import { useState } from 'react'

function AvatarContent({ user, fallback }) {
  const [failedUrl, setFailedUrl] = useState('')

  const avatarUrl = user?.avatarUrl || ''

  const name =
    user?.displayName ||
    user?.username ||
    '?'

  const initial = name.trim().charAt(0).toUpperCase() || '?'

  if (avatarUrl && avatarUrl !== failedUrl) {
    return (
      <img
        key={avatarUrl}
        src={avatarUrl}
        alt=""
        onError={() => setFailedUrl(avatarUrl)}
        style={{
          position: 'absolute',
          inset: 0,
          display: 'block',
          width: '100%',
          height: '100%',
          objectFit: 'cover',
          borderRadius: '50%',
          pointerEvents: 'none',
        }}
      />
    )
  }

  return <span>{fallback || initial}</span>
}

export default AvatarContent