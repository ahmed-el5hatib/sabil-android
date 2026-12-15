import { BI_SEPARATOR, arForStored, splitBi, stripIpcPrefix } from '../../../shared/i18n-error.js'

export function humanDuration(seconds: number | null): string {
  if (seconds === null || !Number.isFinite(seconds) || seconds <= 0) return ''
  const total = Math.round(seconds)
  const hours = Math.floor(total / 3600)
  const minutes = Math.floor((total % 3600) / 60)
  const rest = total % 60
  if (hours > 0) return `${hours}:${String(minutes).padStart(2, '0')}:${String(rest).padStart(2, '0')}`
  return `${minutes}:${String(rest).padStart(2, '0')}`
}

export function humanBytes(bytes: number | null): string {
  if (bytes === null || !Number.isFinite(bytes) || bytes <= 0) return ''
  if (bytes < 1024) return `${Math.round(bytes)} بايت`
  const units = ['كيلو', 'ميجا', 'جيجا']
  let value = bytes / 1024
  let unit = 0
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024
    unit++
  }
  return `${value < 10 ? value.toFixed(1) : Math.round(value)} ${units[unit]}`
}

export function humanSpeed(bytesPerSecond: number): string {
  if (!bytesPerSecond || bytesPerSecond <= 0) return ''
  return `${humanBytes(bytesPerSecond)}/ث`
}

/**
 * What the window says when a tool fails. A sentence the app itself wrote comes
 * back in Arabic; anything still in English is replaced, because a raw yt-dlp
 * or ffmpeg line is not something to put on his screen. The original is one
 * click away through errorDetail.
 */
export const GENERIC_ERROR = 'حصلت مشكلة مش متوقعة. جرّب تاني، ولو اتكررت افتح التفاصيل.'

const LATIN = /[A-Za-z]{3,}/

const WRAPPER = /^(?:Error: )*(?:Error invoking remote method '[^']*': )?(?:Error: )*/i

export function arabicError(message: string): string {
  let clean = stripIpcPrefix(String(message ?? ''))
  clean = clean.replace(WRAPPER, '').trim()
  const halves = splitBi(clean)
  if (halves) return halves.ar.trim()
  const known = arForStored(clean)
  if (known) return known
  if (LATIN.test(clean)) return GENERIC_ERROR
  return clean.trim()
}

/** The tool's own words, kept for the person who asks to see them. */
export function errorDetail(message: string): string {
  const clean = stripIpcPrefix(String(message ?? ''))
  const at = clean.indexOf(BI_SEPARATOR)
  return (at === -1 ? clean : clean.slice(at + 1)).trim()
}

const AR_DATE = new Intl.DateTimeFormat('ar-EG', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', numberingSystem: 'latn' })

export function todayLabel(): string {
  try {
    return AR_DATE.format(new Date())
  } catch {
    return new Date().toLocaleDateString()
  }
}
