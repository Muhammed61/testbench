import { StrictMode, useState } from 'react'
import { createRoot } from 'react-dom/client'
import './styles.css'
import { App } from './App'
import { PatternRunner } from './pages/Screen'

/** HDMI testinde harici ekranda açılan ayrı pencere: sadece test desenleri */
function PatternWindow() {
  const [i, setI] = useState(0)
  return <PatternRunner index={i} setIndex={setI} onExit={() => window.close()} />
}

const isPattern = location.hash === '#pattern'

createRoot(document.getElementById('root')!).render(<StrictMode>{isPattern ? <PatternWindow /> : <App />}</StrictMode>)
