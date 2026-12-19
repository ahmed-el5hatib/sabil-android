import type { QcfPage } from '@core/src/shared/qcf4'

/**
 * تحميل صفحات QCF4 من ملفات JSON منفصلة (مش متحقنة في app.js).
 *
 * الملفات بتتنسخ جنب التطبيق وقت البناء (www/qcf4/pages/*.json)، فالصفحة
 * بتتحمّل من الجهاز نفسه — أوفلاين وبدون شبكة — وأول فتحة بتوفر قراءة ٩ ميجا
 * من الـbundle.
 */
const cache = new Map<number, QcfPage>()

const base = new URL('qcf4/pages/', document.baseURI)

export function qcfPageCached(page: number): QcfPage | null {
  return cache.get(page) ?? null
}

export async function loadQcfPage(page: number): Promise<QcfPage | null> {
  const hit = cache.get(page)
  if (hit) return hit
  try {
    const res = await fetch(new URL(`${String(page).padStart(3, '0')}.json`, base))
    if (!res.ok) return null
    const data = (await res.json()) as QcfPage
    cache.set(page, data)
    return data
  } catch {
    return null
  }
}

/**
 * حدود كتلة النص في الطبعة لصفحة فيها رأس سورة: [أول حبر، آخر حبر، عدد
 * السطور] كنسبة من ارتفاع الصفحة. null للصفحات العادية.
 *
 * الملف بيتنسخ جنب الصفحات في www/qcf4/frames.json. أول نداء بيرجّع null
 * لحد ما الملف يوصل، وبعدها القيمة بتتخزن.
 */
let frames: Record<string, number[]> | null = null
let framesStarted = false

export function qcfFrame(page: number): number[] | null {
  if (!frames && !framesStarted) {
    framesStarted = true
    void fetch(new URL('qcf4/frames.json', document.baseURI))
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data && typeof data === 'object') frames = data as Record<string, number[]>
      })
      .catch(() => undefined)
  }
  if (!frames) return null
  return frames[String(page)] ?? null
}
