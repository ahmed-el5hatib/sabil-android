import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '../../src/renderer/src/styles.css'
import './mobile.css'
import App from './App'
import { installSabilApi } from './api'

// The same components the desktop window renders, against the phone's storage.
installSabilApi()

createRoot(document.getElementById('root') as HTMLElement).render(
  <StrictMode>
    <App />
  </StrictMode>
)
