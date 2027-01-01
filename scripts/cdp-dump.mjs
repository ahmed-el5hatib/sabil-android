// Client صغير لـChrome DevTools Protocol: بيقيّم تعبير في صفحة الـWebView
// ويطبع النتيجة. مستخدم في فحص التخطيط على الجهاز بس (بناء اختبار).
import { readFileSync } from 'node:fs'
const [, , wsUrl, exprPath] = process.argv
const expr = readFileSync(exprPath, 'utf8')
const ws = new WebSocket(wsUrl)
let id = 1
const timer = setTimeout(() => { console.error('timeout'); process.exit(2) }, 20000)
ws.addEventListener('open', () => {
  ws.send(JSON.stringify({ id, method: 'Runtime.evaluate', params: { expression: expr, returnByValue: true, awaitPromise: true } }))
})
ws.addEventListener('message', (ev) => {
  const msg = JSON.parse(ev.data)
  if (msg.id !== id) return
  clearTimeout(timer)
  const r = msg.result
  if (r && r.exceptionDetails) { console.error('JS error:', JSON.stringify(r.exceptionDetails)); process.exit(3) }
  const v = r && r.result && r.result.value
  console.log(typeof v === 'string' ? v : JSON.stringify(v, null, 1))
  ws.close()
  process.exit(0)
})
ws.addEventListener('error', (e) => { console.error('ws error', e && e.message); process.exit(1) })
