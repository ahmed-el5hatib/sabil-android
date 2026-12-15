/**
 * One message, two languages.
 *
 * The engine does not know which language the window is showing, so a message
 * it raises carries both halves and the window picks one. The separator is a
 * character that cannot appear in either sentence.
 */
export const BI_SEPARATOR = '\u001f'

export function bi(ar: string, en: string): string {
  return `${ar}${BI_SEPARATOR}${en}`
}

/** Split a message that may carry an English half; null when it does not. */
export function splitBi(message: string): { ar: string; en: string } | null {
  const at = message.indexOf(BI_SEPARATOR)
  if (at === -1) return null
  return { ar: message.slice(0, at), en: message.slice(at + 1) }
}

/**
 * Electron wraps a failed IPC call as `Error invoking remote method 'x': Error: …`,
 * which would otherwise end up in front of the sentence shown to the person.
 */
export function stripIpcPrefix(message: string): string {
  const match = /^(?:Error invoking remote method '[^']*': )?(?:Error: )?/.exec(message)
  return match && match[0] ? message.slice(match[0].length) : message
}

/**
 * Sentences the engine has already written in English and stored in a job or a
 * queue file. Rows outlive the release that wrote them, so the window
 * translates them on the way out. No match means the sentence stays as it is:
 * a guess would be worse than the original words.
 */
const STORED: Array<[RegExp, (match: RegExpMatchArray) => string]> = [
  [/^The downloaded file disappeared$/, () => 'الملف اللي نزّلناه اختفى'],
  [/^Incomplete download: (\d+) of (\d+) bytes$/, (m) => `النزيل وقف ناقص: ${m[1]} من ${m[2]} بايت`],
  [/^Download failed after (\d+) attempts/, (m) => `النزيل فشل بعد ${m[1]} محاولات`],
  [/^HTTP (\d{3})/, (m) => `السيرفر رد بـ HTTP ${m[1]}`],
  [/^the connection closed before the range was complete$/i, () => 'الاتصال اتقطع قبل ما الجزء يخلص'],
  [/^yt-dlp could not read that link$/, () => 'yt-dlp مش قادر يقرا اللينك ده'],
  [/^yt-dlp returned something unexpected/, () => 'yt-dlp رجّع حاجة مش متوقعة'],
  [/^The download queue is not ready yet$/, () => 'قائمة التحميل لسه مش جاهزة'],
  [/^That does not look like a link/, () => 'ده مش شكله لينك (لازم يبدأ بـ http أو https)'],
  [/^Choose a future start time/, () => 'اختار وقت بداية في المستقبل، أو سيبها فاضية عشان يبدأ على طول.'],
  [/^yt-dlp is not installed yet/, () => 'yt-dlp لسه مش مثبّت. افتح الإعدادات وثبّته الأول.'],
  [/^yt-dlp finished without saving a file/, () => 'yt-dlp خلص من غير ما ينزّل أي ملف. جرّب تاني، ولو اتكرر شغّل "Use browser cookies".'],
  [/^ffmpeg was not found inside the downloaded archive$/, () => 'ffmpeg مش موجود جوه الملف اللي نزّلناه'],
  [/^Not a zip file/, () => 'الملف اللي نزّلناه مش zip سليم'],
  [/^Automatic ffmpeg install is only wired up for Windows/, () => 'تثبيت ffmpeg التلقائي للويندوز بس؛ ثبّته بأمر مدير الحزم عندك.']
]

/** The Arabic sentence for a stored English message, or null when unknown. */
export function arForStored(message: string): string | null {
  const text = message.trim()
  for (const [pattern, say] of STORED) {
    const match = text.match(pattern)
    if (match) return say(match)
  }
  return null
}

/**
 * The log lines the app writes itself. Raw output from yt-dlp and ffmpeg goes
 * through untouched: it is the tool's own words, and it is what makes a log
 * worth reading when something breaks.
 */
const LOG: Array<[RegExp, (match: RegExpMatchArray) => string]> = [
  [/^removed partial (.+)$/, (m) => `شال الملف الناقص ${m[1]}`],
  [/^error: (.+)$/, (m) => `خطأ: ${arForStored(m[1]) ?? m[1]}`],
  [/^saved to (.+)$/, (m) => `اتحفظ في ${m[1]}`],
  [/^subtitles: (.+)$/, (m) => `الترجمة: ${m[1]}`],
  [/^(\d+) of (\d+) files are no longer on disk$/, (m) => `${m[1]} من ${m[2]} ملف مش موجودين على الجهاز`],
  [/^transcribing locally, nothing leaves this machine$/, () => 'بنفرّغ الصوت على الجهاز، مفيش حاجة بتطلع منه'],
  [/^transcribing (.+)$/, (m) => `بنفرّغ ${m[1]}`],
  [/^transcript failed: (.+)$/, (m) => `التفريغ فشل: ${arForStored(m[1]) ?? m[1]}`],
  [/^transcript: (.+)$/, (m) => `التفريغ: ${m[1]}`]
]

/** The Arabic wording for one of the app's own log lines, or null. */
export function arForLog(line: string): string | null {
  const text = line.trim()
  for (const [pattern, say] of LOG) {
    const match = text.match(pattern)
    if (match) return say(match)
  }
  return null
}
