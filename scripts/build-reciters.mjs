#!/usr/bin/env node
/**
 * Write the recitation source into the app as data.
 *
 * mp3quran.net publishes two things we use, both read here at build time so the
 * app carries a fixed, inspectable list instead of trusting whatever the API
 * says at runtime:
 *   - verse API: per-ayah MP3 for a reciter, which is what ayah highlighting
 *     will need later;
 *   - v3 moshaf: per-surah MP3, the only form available for some reciters.
 *
 * Nothing is downloaded into the repository: these are base URLs, and audio is
 * fetched at runtime from their CDN and credited in NOTICE.
 */
import { readFile, writeFile } from 'node:fs/promises'

const OUT = new URL('../src/shared/content/reciters.json', import.meta.url)
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)'

/** The reciters we list, matched by their own published names, never guessed. */
const WANTED = [
  { slug: 'minshawi', names: ['محمد صديق المنشاوي'], rewaya: 'حفص عن عاصم' },
  { slug: 'abdulbasit', names: ['عبدالباسط عبدالصمد', 'عبد الباسط عبد الصمد'], rewaya: 'حفص عن عاصم' },
  { slug: 'dosari', names: ['ياسر الدوسري'], rewaya: 'حفص عن عاصم' },
  { slug: 'masarawi', names: ['أحمد عيسى المعصراوي'], rewaya: 'حفص عن عاصم' }
]

const get = async (url) => {
  const response = await fetch(url, { headers: { 'user-agent': UA } })
  if (!response.ok) throw new Error(`${url}: ${response.status}`)
  return response.json()
}

const verse = await get('https://mp3quran.net/api/verse/verse_ar.json')
const v3 = await get('https://mp3quran.net/api/v3/reciters?language=ar')

const out = []
for (const want of WANTED) {
  const perAyah = verse.reciters_verse.find((r) => want.names.includes(r.name.trim()) && r.rewaya === want.rewaya)
  // The moshaf list is per recitation edition: keep حفص مرتل only, so the app
  // never plays a different rewaya than the one it names.
  const perSurah = v3.reciters
    .filter((r) => want.names.includes((r.name ?? '').trim()))
    .flatMap((r) => (r.moshaf ?? []).map((m) => ({ reciter: r.name, ...m })))
    .find((m) => (m.name ?? '').includes(want.rewaya) && (m.name ?? '').includes('مرتل'))

  const ayahUrl = perAyah ? (perAyah.audio_url_bit_rate_128 || perAyah.audio_url_bit_rate_64 || perAyah.audio_url_bit_rate_32_ || null) : null
  const surahServer = perSurah?.server ?? null

  out.push({
    slug: want.slug,
    name: perAyah?.name?.trim() ?? perSurah?.name?.trim() ?? want.names[0],
    rewaya: perAyah?.rewaya ?? want.rewaya,
    style: perAyah?.musshaf_type ?? perSurah?.moshaf_type ?? 'مرتل',
    /** Per-ayah files, when this reciter has them. */
    ayahBase: ayahUrl,
    /** Per-surah files, when they exist. */
    surahBase: surahServer,
    surahs: perSurah?.surah_total ?? (ayahUrl ? 114 : 0)
  })
}

const file = {
  note: 'التلاوات من mp3quran.net، بتتسمع وتتنزّل من عندهم وقت التشغيل، ومش متضمّنة في التطبيق.',
  source: 'https://mp3quran.net',
  attribution: 'التلاوات من mp3quran.net',
  reciters: out
}
await writeFile(OUT, `${JSON.stringify(file, null, 2)}\n`, 'utf8')
console.log(JSON.stringify(out, null, 2))
