import { useEffect, useState } from 'react'

function Portrait({ url, children }) {
  const [loaded, setLoaded] = useState(false)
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
    {!loaded && children}
    {!failed && <img key={attempt} src={url} alt="" decoding="async"
      onLoad={() => setLoaded(true)}
      onError={() => { setLoaded(false); setFailed(true) }}
      style={{
        position:'absolute', inset:0, display:'block', opacity:loaded ? 1 : 0,
        width:'100%', height:'100%', objectFit:'cover', borderRadius:'50%',
        pointerEvents:'none',
      }}
    />}
  </>
}

export default function AvatarContent({ user, fallback }) {
  const url = user?.avatarUrl
  const name = user?.displayName || user?.username || '?'
  const initial = <span>{fallback || name.trim().charAt(0).toUpperCase() || '?'}</span>
  return url ? <Portrait key={url} url={url}>{initial}</Portrait> : initial
}
