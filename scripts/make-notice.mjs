/**
 * بيولّد NOTICE.md من docs/third-party/sources.json.
 *
 * المصدر الوحيد للحقيقة هو ملف الـJSON (كل رخصة فيه اتقرأت من مصدرها).
 * ممنوع تعديل NOTICE.md بإيد: عدّل الـJSON وشغّل السكربت.
 *
 *   node scripts/make-notice.mjs            # يكتب NOTICE.md
 *   node scripts/make-notice.mjs --build android
 */
import { readFile, writeFile } from 'node:fs/promises'

const BUILD = (() => {
  const i = process.argv.indexOf('--build')
  return i > -1 ? process.argv[i + 1] : 'android'
})()

const UNVERIFIED = /unverified|مفيش|غير مفتوحة|مش موجودة|مش موثّقة|مش رخصة|بيان سماح/i

function distLine(dist) {
  if (!dist) return ''
  const v = dist[BUILD] ?? dist.android ?? ''
  return v ? `  - التوزيع في ${BUILD}: ${v}` : ''
}

function section(c) {
  const out = []
  out.push(`### ${c.component}`)
  out.push(`- الاستخدام: ${c.used_for}`)
  const lic = c.licence ?? 'غير مذكورة'
  out.push(`- الترخيص: ${UNVERIFIED.test(lic) ? `**${lic}**` : lic}`)
  if (c.licence_url) out.push(`- نص الترخيص: ${c.licence_url}`)
  if (c.source_url) out.push(`- المصدر: ${c.source_url}`)
  if (c.attribution_text_ar) out.push(`- الإسناد المطلوب: ${c.attribution_text_ar}`)
  if (c.change_notice) out.push(`- إشعار التغيير: ${c.change_notice}`)
  if (c.sharealike) out.push('- الترخيص ShareAlike: أي تعديل بيتوزّع بنفس الترخيص.')
  const d = distLine(c.distribution)
  if (d) out.push(d)
  return out.join('\n')
}

const raw = await readFile(new URL('../docs/third-party/sources.json', import.meta.url), 'utf8')
const data = JSON.parse(raw)

const verified = data.components.filter((c) => !UNVERIFIED.test(c.licence ?? ''))
const unverified = data.components.filter((c) => UNVERIFIED.test(c.licence ?? ''))

const head = `# NOTICE

> الملف ده **متولّد** من \`docs/third-party/sources.json\` بسكربت \`scripts/make-notice.mjs\`.
> متعدّلوش بإيد. آخر توليد: ${data.generated} لبناء ${BUILD}.

## كود التطبيق
${data.app_code.licence} — ${data.app_code.holder}.
${data.app_code.note}

## مكوّنات موثّقة (الترخيص مقروء من المصدر)

${verified.map(section).join('\n\n')}

## مكوّنات **مش موثّقة** — مفيش ترخيص مكتوب أو الشروط مش متاحة

العناصر دي مش بنوصفها بأنها مفتوحة، وبنذكرها بصراحة عشان تعرف بالظبط إيه اللي
واقف. أي واحد منها بيوقف النشر التجاري لحد ما يتوثّق أو يتشال.

${unverified.map(section).join('\n\n')}

## مخاطر مفتوحة
${(data.open_risks ?? []).map((r) => `- ${r}`).join('\n')}

## ملفات الترخيص الكاملة
- Amiri Quran: \`src/renderer/src/assets/fonts/AmiriQuran-OFL.txt\`
- Cairo: \`src/renderer/src/assets/fonts/Cairo-OFL.txt\`
- Aref Ruqaa: \`src/renderer/src/assets/fonts/ArefRuqaa-OFL.txt\`
`

await writeFile(new URL('../NOTICE.md', import.meta.url), head, 'utf8')
console.log(`NOTICE.md متولّد: ${verified.length} موثّق + ${unverified.length} مش موثّق (بناء ${BUILD})`)
