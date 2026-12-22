import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@core/src/renderer/src/styles.css'
import './mobile.css'
import App from './App'
import { installSabilApi } from './api'
import { prefetchAll } from '@core/src/renderer/src/lib/qcf4-fonts'

installSabilApi()

/**
 * خطوط المصحف بتتحمّل في الخلفية بعد أول تشغيل: شريط رفيع ٢ بكسل تحت الشاشة،
 * مفيش أي حاجة بتتقفل في وش المستخدم. لو النت قطع، اللي اتنزّل بيفضل مخزّن
 * والجولة اللي بعدها بتكمّل من مكانها.
 */
function startFontPrefetch(): void {
  const bar = document.createElement('div')
  bar.className = 'font-prefetch-bar'
  const fill = document.createElement('div')
  fill.className = 'font-prefetch-fill'
  bar.appendChild(fill)
  document.body.appendChild(bar)
  void prefetchAll((done, total) => {
    fill.style.width = `${Math.round((done / total) * 100)}%`
  })
    .then(() => {
      bar.classList.add('done')
      window.setTimeout(() => bar.remove(), 800)
    })
    .catch(() => bar.remove())
}

window.setTimeout(startFontPrefetch, 3000)

createRoot(document.getElementById('root') as HTMLElement).render(
  <StrictMode>
    <App />
  </StrictMode>
)
