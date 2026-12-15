import * as fs from 'node:fs'
import * as path from 'node:path'
import { bi } from '../../shared/i18n-error.js'

const WINDOWS_RESERVED = new Set([
  'con', 'prn', 'aux', 'nul',
  ...Array.from({ length: 9 }, (_, i) => `com${i + 1}`),
  ...Array.from({ length: 9 }, (_, i) => `lpt${i + 1}`)
])

/** Make a string safe to use as a file name on Windows, macOS and Linux. */
export function sanitizeFilename(name: string, maxLength = 120): string {
  let clean = decodeURIComponentSafe(name ?? '').trim()
  clean = clean.replace(/[\u0000-\u001f]/g, '')
  clean = clean.replace(/[<>:"/\\|?*]/g, '_')
  clean = clean.replace(/\s+/g, ' ').trim()
  clean = clean.replace(/^\.+/, '').replace(/\.+$/, '')
  if (!clean) clean = 'download'

  const ext = path.extname(clean)
  let stem = ext ? clean.slice(0, -ext.length) : clean
  if (WINDOWS_RESERVED.has(stem.toLowerCase())) stem = `${stem}_`

  if (stem.length + ext.length > maxLength) {
    stem = stem.slice(0, Math.max(1, maxLength - ext.length)).trim()
  }
  return (stem + ext) || 'download'
}

function decodeURIComponentSafe(value: string): string {
  try {
    return decodeURIComponent(value)
  } catch {
    return value
  }
}

/** Return `file`, or `file (1).ext` / `file (2).ext` when the name is taken. */
export function uniquePath(target: string): string {
  if (!fs.existsSync(target)) return target
  const ext = path.extname(target)
  const stem = target.slice(0, target.length - ext.length)
  for (let i = 1; i < 10000; i++) {
    const candidate = `${stem} (${i})${ext}`
    if (!fs.existsSync(candidate)) return candidate
  }
  return `${stem} (${Date.now()})${ext}`
}

/**
 * Turn a file-system failure into something a person can act on. A raw
 * "ENOENT: no such file or directory, open '/home/…/Downloads/x.mp4'" tells the
 * user nothing about what to do, and the window may be showing Arabic or English.
 */
export function friendlyFileError(message: string): string {
  if (/\bENOENT\b|\bENOTDIR\b/.test(message)) {
    return bi(
      'المجلد اللي بيتحفظ فيه الملفات مش موجود — اختار مجلد تاني من الإعدادات.',
      'The folder it saves into is not there any more — pick another folder in Settings.'
    )
  }
  if (/\bEACCES\b|\bEPERM\b/.test(message)) {
    return bi(
      'البرنامج مش مسموح له يكتب في المجلد ده — اختار مجلد تاني من الإعدادات.',
      'The app is not allowed to write in that folder — pick another folder in Settings.'
    )
  }
  if (/\bENOSPC\b/.test(message)) {
    return bi(
      'مفيش مساحة كفاية على الجهاز — فضّي شوية مساحة وجرّب تاني.',
      'There is no room left on the disk — free some space and try again.'
    )
  }
  if (/\bENAMETOOLONG\b/.test(message)) {
    return bi('اسم الملف طويل أوي — جرّب اسم أقصر.', 'The file name is too long — try a shorter one.')
  }
  if (/\bEBUSY\b/.test(message)) {
    return bi(
      'الملف مفتوح في برنامج تاني — اقفله وجرّب تاني.',
      'Another program is holding that file open — close it and try again.'
    )
  }
  if (/\bEROFS\b/.test(message)) {
    return bi('المكان ده للقراءة بس — اختار مجلد تاني من الإعدادات.', 'That place is read-only — pick another folder in Settings.')
  }
  return message
}

export function humanBytes(n: number | null | undefined): string {
  if (n === null || n === undefined || Number.isNaN(n)) return 'unknown'
  if (n < 1024) return `${Math.round(n)} B`
  const units = ['KB', 'MB', 'GB', 'TB']
  let value = n / 1024
  let unit = 0
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024
    unit++
  }
  return `${value < 10 ? value.toFixed(1) : Math.round(value)} ${units[unit]}`
}

export function hostOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '')
  } catch {
    return ''
  }
}

export function extensionForMime(mime: string | null): string {
  if (!mime) return ''
  const base = mime.split(';')[0].trim().toLowerCase()
  const map: Record<string, string> = {
    'text/html': '.html',
    'text/plain': '.txt',
    'application/pdf': '.pdf',
    'application/zip': '.zip',
    'application/json': '.json',
    'image/jpeg': '.jpg',
    'image/png': '.png',
    'image/gif': '.gif',
    'image/webp': '.webp',
    'video/mp4': '.mp4',
    'audio/mpeg': '.mp3'
  }
  return map[base] ?? ''
}

export function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}
