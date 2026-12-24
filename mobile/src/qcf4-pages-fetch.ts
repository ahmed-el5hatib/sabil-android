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

let blocks: Record<string, number[]> | null = null
let blocksStarted = false

/**
 * حدود حبر النص في الطبعة لكل صفحة: [أول حبر، آخر حبر] من ارتفاع الصفحة.
 * الملف بيتنسخ في www/qcf4/blocks.json. لما يوصل بنبلّغ الصفحة تعيد الرسم
 * (حدث qcf4-blocks) عشان الهوامش تتظبط على قياس الطبعة مش على الافتراضي.
 */
export function qcfBlock(page: number): number[] | null {
  if (!blocks && !blocksStarted) {
    blocksStarted = true
    void fetch(new URL('qcf4/blocks.json', document.baseURI))
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data && typeof data === 'object') {
          blocks = data as Record<string, number[]>
          window.dispatchEvent(new Event('qcf4-blocks'))
        }
      })
      .catch(() => undefined)
  }
  if (!blocks) return null
  return blocks[String(page)] ?? null
}

let lineRows: Record<string, number[][]> | null = null
let lineRowsStarted = false

/**
 * هندسة سطور الطبعة: [[مركز السطر, أول الحبر, آخر الحبر], ...] كنسبة من
 * الصفحة. الملف بيتنسخ في www/qcf4/lines.json.
 */
export function qcfLines(page: number): number[][] | null {
  if (!lineRows && !lineRowsStarted) {
    lineRowsStarted = true
    void fetch(new URL('qcf4/lines.json', document.baseURI))
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data && typeof data === 'object') {
          lineRows = data as Record<string, number[][]>
          window.dispatchEvent(new Event('qcf4-blocks'))
        }
      })
      .catch(() => undefined)
  }
  if (!lineRows) return null
  return lineRows[String(page)] ?? null
}

/**
 * تصحيح الحبر المقيس من بره التطبيق (inkfix.json): لكل صفحة ارتفاع حبر السطر
 * المطلوب (ih) وهندسة السطور بعد التصحيح. الصفحات اللي مش هنا بتفضل على
 * lines.json. الملف بيتنسخ في www/qcf4/inkfix.json.
 */
// النوع من الكور نفسه: الحقول بتزيد مع كل جولة معايرة (dy/dx/dw/dl/fs/pdt…)،
// ونسخة محلية قديمة بتكسر التايب تشيك وبتخفي حقول جديدة.
import type { QcfInkFix } from '@core/src/renderer/src/lib/qcf4-pages'

export type { QcfInkFix }

let inkFix: Record<string, QcfInkFix> | null = null
let inkFixStarted = false

export function qcfInkFix(page: number): QcfInkFix | null {
  if (!inkFix && !inkFixStarted) {
    inkFixStarted = true
    void fetch(new URL('qcf4/inkfix.json', document.baseURI))
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data && typeof data === 'object') {
          inkFix = data as Record<string, QcfInkFix>
          window.dispatchEvent(new Event('qcf4-blocks'))
        }
      })
      .catch(() => undefined)
  }
  if (!inkFix) return null
  return inkFix[String(page)] ?? null
}

/**
 * تحميل هندسة الطبعة (frames/blocks/lines/inkfix) قبل أول رسم.
 *
 * الملفات كانت بتتحمّل عند أول طلب، فلو وصلت بعد ما الضبط استقر الرسم بيفضل
 * على الافتراضي: نفس الصفحة بتطلع مرة صح ومرة غلط. بنستناها مرة واحدة قبل ما
 * React يتركّب، فكل رسم بيبدأ والهندسة موجودة.
 */
let geomReady: Promise<void> | null = null

export function preloadQcfGeom(): Promise<void> {
  if (geomReady) return geomReady
  const load = async (url: string): Promise<Record<string, unknown> | null> => {
    try {
      const res = await fetch(new URL(url, document.baseURI))
      if (!res.ok) return null
      const data = (await res.json()) as Record<string, unknown>
      return data && typeof data === 'object' ? data : null
    } catch {
      return null
    }
  }
  geomReady = Promise.all([
    load('qcf4/frames.json'),
    load('qcf4/blocks.json'),
    load('qcf4/lines.json'),
    load('qcf4/inkfix.json')
  ]).then(([f, b, l, i]) => {
    if (f) frames = f as Record<string, number[]>
    if (b) blocks = b as Record<string, number[]>
    if (l) lineRows = l as Record<string, number[][]>
    if (i) inkFix = i as Record<string, QcfInkFix>
    framesStarted = true
    blocksStarted = true
    lineRowsStarted = true
    inkFixStarted = true
  })
  return geomReady
}
