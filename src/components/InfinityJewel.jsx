import { useId, useState } from 'react'
import scene from '../assets/jewel-face.webp'

// Trace the walnut chat crystal in its original 4:3 frame, including both openings.
const facets = 'M 72 223 C 79 140 177 103 275 194 C 306 158 350 102 417 106 C 479 106 534 157 534 211 C 534 273 476 318 411 315 C 360 314 316 276 288 244 C 235 295 198 316 158 314 C 109 311 70 273 72 223 Z M 136 228 C 136 187 195 172 254 226 C 195 280 137 275 136 228 Z M 307 225 C 371 161 449 153 460 207 C 459 249 400 291 307 225 Z'

function Orbit({ front }) {
  return <g transform="rotate(-12 300 211)" opacity={front ? 1 : .62}>
    <ellipse cx="300" cy="211" rx="283" ry="71" stroke="#ffe2ad" strokeWidth="1.25" fill="none" />
    <g className="jewelTrail" fill="none" strokeLinecap="round">
      <ellipse cx="300" cy="211" rx="283" ry="71" pathLength="100" stroke="#ffdda1" strokeWidth="2" strokeDasharray="6 94"/>
      <ellipse cx="300" cy="211" rx="283" ry="71" pathLength="100" stroke="#fffdf3" strokeWidth="7" strokeDasharray=".01 99.99"/>
    </g>
  </g>
}

export default function InfinityJewel() {
  const [ready, setReady] = useState(false)
  const id = useId().replace(/[^a-zA-Z0-9_-]/g, '')
  return <div className="infinityJewel" aria-hidden="true">
    <svg viewBox="0 65 600 292">
      <defs>
        <linearGradient id={id+'-gold'} x2="0" y2="1">
          <stop stopColor="#ffebc6"/>
          <stop offset=".35" stopColor="#a4643b"/>
          <stop offset=".52" stopColor="#fff4dd"/>
          <stop offset=".72" stopColor="#804629"/>
          <stop offset="1" stopColor="#ffdbab"/>
        </linearGradient>
        <clipPath id={id+'-gem'}><path clipRule="evenodd" d={facets}/></clipPath>
        <clipPath id={id+'-front'}><rect x="0" y="211" width="600" height="180" transform="rotate(-12 300 211)"/></clipPath>
      </defs>
      <Orbit />
      <g clipPath={'url(#'+id+'-gem)'}>
        <rect x="63" y="99" width="480" height="222" fill={'url(#'+id+'-gold)'}/>
        <image href={scene} x="63" y="99" width="480" height="222"
          opacity={ready ? 1 : 0} onLoad={async event => {
            const image = event.currentTarget
            try { await image.decode?.() } catch { /* The load event already succeeded. */ }
            setReady(true)
          }}/>
      </g>
      <g clipPath={'url(#'+id+'-front)'}><Orbit front /></g>
    </svg>
  </div>
}
