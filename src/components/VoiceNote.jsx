import { useRef, useState } from 'react'

function clock(seconds) {
  if (!Number.isFinite(seconds)) return '–:––'
  return Math.floor(seconds / 60) + ':' + String(Math.floor(seconds % 60)).padStart(2, '0')
}

export default function VoiceNote({ url, sender }) {
  const player = useRef(null)
  const [duration, setDuration] = useState(0)
  const [position, setPosition] = useState(0)
  const [playing, setPlaying] = useState(false)
  const [fallback, setFallback] = useState(false)
  const [peaks, setPeaks] = useState([])
  const decoded = useRef(false)
  async function analyse(node) {
    if (decoded.current || !window.OfflineAudioContext || !(node.duration <= 120)) return
    decoded.current = true
    try {
      const buffer = await (await fetch(url)).arrayBuffer()
      if (!node.isConnected || buffer.byteLength > 8000000) return
      const data = (await new OfflineAudioContext(1, 1, 8000).decodeAudioData(buffer)).getChannelData(0)
      const bars = Array.from({length: 34}, (_, i) => {
        let peak = 0
        for (let j = Math.floor(i * data.length / 34); j < (i+1)*data.length/34; j+=4)
          peak = Math.max(peak, Math.abs(data[j]))
        return peak
      })
      const max = Math.max(.01, ...bars)
      if (node.isConnected) setPeaks(bars.map(v => 4 + Math.round(20*Math.sqrt(v/max))))
    } catch { /* Playback remains available with a segmented seek bar. */ }
  }
  const ready = Number.isFinite(duration) && duration > 0
  if (fallback) return <audio controls src={url} style={{width:'100%',minWidth:0}}/>
  return <div className="woiVoiceNote">
    <audio ref={player} src={url} preload="metadata" hidden
      onDurationChange={e=>setDuration(e.currentTarget.duration)}
      onLoadedMetadata={e=>setDuration(e.currentTarget.duration)}
      onPlay={e=>{setPlaying(true); void analyse(e.currentTarget)}}
      onPause={()=>setPlaying(false)} onEnded={()=>{setPosition(0);setPlaying(false)}}
      onTimeUpdate={e=>setPosition(e.currentTarget.currentTime)}
      onError={()=>setFallback(true)}/>
    <button type="button" aria-label={playing?'Pause voice note':'Play voice note'}
      onClick={()=>playing ? player.current.pause() : player.current.play().catch(()=>setFallback(true))}>
      <svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
        <path d={playing?'M5 4h5v16H5z M14 4h5v16h-5z':'M6 3v18l15-9z'}/>
      </svg>
    </button>
    <div className="woiWave">
      {Array.from({length:34},(_,i)=><i key={i} style={{height:peaks[i] || [6,11,16,10,7,14,9][i%7],opacity:ready && i/34<position/duration?1:.43}}/>)}
      <input type="range" aria-label="Seek voice note" min="0" max={ready?duration:1} step=".05"
        disabled={!ready} value={ready?position:0} onChange={e=>{player.current.currentTime=Number(e.target.value);setPosition(Number(e.target.value))}}/>
    </div>
    <span className="woiVoiceSender" aria-hidden="true">{(sender || '?').slice(0,1).toUpperCase()}<svg width="15" height="15" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2" fill="none"><rect x="9" y="2" width="6" height="13" rx="3"/><path d="M5 10a7 7 0 0 0 14 0M12 17v5"/></svg></span>
    <small>{clock(playing || position ? position : duration)}</small>
  </div>
}
