import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource/ibm-plex-sans/latin-400.css'
import '@fontsource/ibm-plex-sans/latin-500.css'
import '@fontsource/ibm-plex-sans/latin-600.css'
import '@fontsource/ibm-plex-mono/latin-400.css'
import '@fontsource-variable/space-grotesk'
import './index.css'
import App from './App'
import { AppGuard } from './LoadGuard'
import { afterFirstPaint } from './preShell'
import { initAnalytics } from './analytics'
import { openLab } from './lab'

document.documentElement.dataset.mode = 'calm'
// the owner's private link is read first (lab.ts): it must be out of the address before analytics looks at it, and the app must know
const lab = openLab()
// the static hero in index.html is on screen first; the app takes over right after its picture has painted
void Promise.all([lab, afterFirstPaint()]).then(() => createRoot(document.getElementById('root')!).render(<StrictMode><AppGuard><App /></AppGuard></StrictMode>))
void lab.then(initAnalytics)
