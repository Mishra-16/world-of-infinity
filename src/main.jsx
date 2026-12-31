import "./Fluid.css"
import './Directory.css'
import './Studio.css'
import './Auric.css'
import './Sand.css'
import './Champagne.css'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './Lens.css'
import './Mirror.css'
import './Prism.css'
import './index.css'
import './AmberGlass.css'
import App from './App.jsx'
import './CoffeeGlass.css'

import { bindOptics } from './components/optics'

const release = bindOptics()
if (import.meta.hot) import.meta.hot.dispose(release)

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <App />
  </StrictMode>,
)
