import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@core/src/renderer/src/styles.css'
import './mobile.css'
import App from './App'
import { installSabilApi } from './api'

installSabilApi()

createRoot(document.getElementById('root') as HTMLElement).render(
  <StrictMode>
    <App />
  </StrictMode>
)
