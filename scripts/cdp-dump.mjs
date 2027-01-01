// Client صغير لـChrome DevTools Protocol: بيقيّم تعبير في صفحة الـWebView
// ويطبع الرد كامل. مستخدم في فحص التخطيط على الجهاز بس (بناء اختبار).
import { readFileSync } from 'node:fs'
const [, , wsUrl, exprPath] = process.argv
const expr = readFileSync(exprPath, 'utf8')
const ws = new WebSocket(wsUrl)
const seen = []
const done = (code) => {
  console.log(JSON.stringify(seen, null, 1))
  try { ws.close() } catch {}
  process.exit(code)
}
const timer = setTimeout(() => { console.error('timeout after 20s'); done(2) }, 20000)
ws.addEventListener('open', () => {
  ws.send(JSON.stringify({ id: 1, method: 'Runtime.enable' }))
  ws.send(JSON.stringify({ id: 2, method: 'Runtime.evaluate', params: { expression: expr, returnByValue: true, awaitPromise: true, allowUnsafeEvalBlockedByCSP: true } }))
})
ws.addEventListener('message', (ev) => {
  let msg
  try { msg = JSON.parse(ev.data) } catch { seen.push({ raw: String(ev.data).slice(0, 200) }); return }
  if (msg.id === 2) { seen.push(msg); clearTimeout(timer); done(0); return }
  if (msg.id === 1) seen.push({ enable: msg.result || msg.error })
})
ws.addEventListener('error', (e) => { console.error('ws error', e && e.message); done(1) })
