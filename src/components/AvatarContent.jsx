import { useEffect, useState } from 'react'

function Portrait({ url, children }) {
  const [attempt, setAttempt] = useState(0)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    if (!failed || attempt >= 2) return
    const timer = setTimeout(() => {
      setAttempt(value => value + 1)
      setFailed(false)
    }, attempt ? 2500 : 450)
    return () => clearTimeout(timer)
  }, [attempt, failed])

  return <>
    {failed && children}
    {!failed && <img key={attempt} src={url} alt="" decoding="sync" loading="eager" fetchPriority="high"
      onError={() => setFailed(true)}
      style={{
        position:'absolute', inset:0, display:'block',
        width:'100%', height:'100%', objectFit:'cover', borderRadius:'50%',
        pointerEvents:'none',
      }}
    />}
  </>
}

export default function AvatarContent({ user, fallback }) {
  const url = user?.avatarUrl
  const name = user?.username || user?.displayName || '?'
  const initial = <span>{user?.username?.trim().charAt(0).toUpperCase() || fallback || name.trim().charAt(0).toUpperCase() || '?'}</span>
  return url ? <Portrait key={url} url={url}>{initial}</Portrait> : initial
}
