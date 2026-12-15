import { BI_SEPARATOR, arForStored, splitBi, stripIpcPrefix } from '../../../shared/i18n-error.js'

export function humanDuration(seconds: number | null): string {
  if (seconds === null || !Number.isFinite(seconds) || seconds <= 0) return ''
  const total = Math.round(seconds)
  const hours = Math.floor(total / 3600)
  const minutes = Math.floor((total % 3600) / 60)
  const rest = total % 60
  if (hours > 0) return toArabicDigits(`${hours}:${String(minutes).padStart(2, '0')}:${String(rest).padStart(2, '0')}`)
  return toArabicDigits(`${minutes}:${String(rest).padStart(2, '0')}`)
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

export const toArabicDigits = (value: number | string): string =>
  String(value).replace(/[0-9]/g, (digit) => '٠١٢٣٤٥٦٧٨٩'[Number(digit)])

/** Read a number the way the field shows it: ٥ and 5 both mean five. */
const NUMBER_WORDS: Record<string, number> = {
  واحد: 1,
  واحدة: 1,
  اثنان: 2,
  اثنين: 2,
  اثنتان: 2,
  ثلاثة: 3,
  اربعة: 4,
  أربعة: 4,
  خمسة: 5,
  ستة: 6,
  سبعة: 7,
  ثمانية: 8,
  تسعة: 9,
  عشرة: 10,
  عشرون: 20,
  ثلاثون: 30
}

/** Reads what he actually types: ٥، 5، or «خمسة». */
export function fromArabicDigits(value: string): number {
  const text = value.trim()
  const word = NUMBER_WORDS[text]
  if (word) return word
  const western = text.replace(/[٠-٩]/g, (digit) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(digit)))
  return Number(western.replace(/[^0-9]/g, ''))
}

export function todayLabel(): string {
  try {
    // The date is digits like everything else in the app, not Latin ones.
    return toArabicDigits(AR_DATE.format(new Date()))
  } catch {
    return toArabicDigits(new Date().toLocaleDateString('ar-EG'))
  }
}

/**
 * A count for the screen.
 *
 * In Arabic-Indic numerals a five is a closed circle and reads as a zero at
 * body size, so a count containing one is spelled out instead: «خمسة دروس»,
 * not «٥ دروس», which reads as «٠ دروس».
 */
const ONES = ['صفر', 'واحد', 'اثنان', 'ثلاثة', 'أربعة', 'خمسة', 'ستة', 'سبعة', 'ثمانية', 'تسعة']
const TEENS = [
  'عشرة',
  'أحد عشر',
  'اثنا عشر',
  'ثلاثة عشر',
  'أربعة عشر',
  'خمسة عشر',
  'ستة عشر',
  'سبعة عشر',
  'ثمانية عشر',
  'تسعة عشر'
]
const TENS = ['', '', 'عشرون', 'ثلاثون', 'أربعون', 'خمسون', 'ستون', 'سبعون', 'ثمانون', 'تسعون']
const HUNDREDS = ['', 'مئة', 'مئتان', 'ثلاثمئة', 'أربعمئة', 'خمسمئة', 'ستمئة', 'سبعمئة', 'ثمانمئة', 'تسعمئة']

function words(n: number, feminine = false): string {
  // «واحد نسخة» is wrong; نسخة is feminine, so it is «واحدة نسخة».
  const unit = (value: number): string => {
    if (!feminine) return ONES[value]
    if (value === 1) return 'واحدة'
    if (value === 2) return 'اثنتان'
    return ONES[value]
  }
  if (n < 10) return unit(n)
  if (n < 20) return TEENS[n - 10]
  if (n < 100) {
    const tens = Math.floor(n / 10)
    const rest = n % 10
    return rest === 0 ? TENS[tens] : `${unit(rest)} و${TENS[tens]}`
  }
  if (n < 1000) {
    const hundreds = Math.floor(n / 100)
    const rest = n % 100
    return rest === 0 ? HUNDREDS[hundreds] : `${HUNDREDS[hundreds]} و${words(rest, feminine)}`
  }
  return String(n)
}


/**
 * Always in words, for lines that should read as one deliberate sentence.
 * Pass `feminine` for a feminine counted noun (نسخة، صفحة، آية).
 */
export function countWords(value: number, feminine = false): string {
  return words(Math.max(0, Math.round(value)), feminine)
}

/** Digits normally; words when the number would show a five. */
export function count(value: number, feminine = false): string {
  const n = Math.max(0, Math.round(value))
  return String(n).includes('5') ? words(n, feminine) : toArabicDigits(n)
}

/**
 * A page or ayah number: always digits, never words.
 *
 * A position is something he compares and scans («١٢٢–٢٤٢»), so it keeps its
 * digits; the words rule is for counts, where a lone ٥ would read as ٠.
 */
export function pageNumber(value: number): string {
  return toArabicDigits(Math.max(0, Math.round(value)))
}
