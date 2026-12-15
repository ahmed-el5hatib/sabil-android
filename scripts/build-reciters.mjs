#!/usr/bin/env node
/**
 * The whole reciter catalogue, read from mp3quran.net at build time.
 *
 * One entry per recitation edition (reciter + moshaf), because the rewaya is
 * part of what he is choosing. Each entry says whether the source has per-ayah
 * files for it, which is what decides whether the player can follow ayah by
 * ayah, and that has to be visible before he taps.
 *
 * Nothing is downloaded into the repository: these are base URLs, and audio is
 * fetched at runtime from their CDN and credited in NOTICE.
 */
import { writeFile } from 'node:fs/promises'

const OUT = new URL('../src/shared/content/reciters.json', import.meta.url)
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)'

const get = async (url) => {
  const response = await fetch(url, { headers: { 'user-agent': UA } })
  if (!response.ok) throw new Error(`${url}: ${response.status}`)
  return response.json()
}

const verse = await get('https://mp3quran.net/api/verse/verse_ar.json')
const v3 = await get('https://mp3quran.net/api/v3/reciters?language=ar')

/** Per-ayah files, keyed by the reciter name the verse API publishes. */
const ayahByName = new Map()
for (const entry of verse.reciters_verse) {
  const url = entry.audio_url_bit_rate_128 || entry.audio_url_bit_rate_64 || entry.audio_url_bit_rate_32_ || null
  if (!url) continue
  const name = (entry.name ?? '').trim()
  if (!ayahByName.has(name)) ayahByName.set(name, [])
  ayahByName.get(name).push({ rewaya: entry.rewaya, style: entry.musshaf_type, url })
}

const editions = []
for (const reciter of v3.reciters) {
  const name = (reciter.name ?? '').trim()
  if (!name) continue
  for (const moshaf of reciter.moshaf ?? []) {
    const label = (moshaf.name ?? '').trim()
    // «حفص عن عاصم - مرتل» → rewaya and style, as the source writes them.
    const dash = label.lastIndexOf(' - ')
    const rewaya = dash > 0 ? label.slice(0, dash).trim() : label
    const style = dash > 0 ? label.slice(dash + 3).trim() : ''
    const perAyah = (ayahByName.get(name) ?? []).find((entry) => entry.rewaya === rewaya)
    editions.push({
      id: `${reciter.id}-${moshaf.id}`,
      name,
      rewaya,
      style,
      ayahBase: perAyah?.url ?? null,
      surahBase: moshaf.server ?? null,
      suras: moshaf.surah_total ?? 0
    })
  }
}

editions.sort((a, b) => a.name.localeCompare(b.name, 'ar'))

const file = {
  note: 'التلاوات من mp3quran.net، بتتسمع وتتنزّل من عندهم وقت التشغيل، ومش متضمّنة في التطبيق.',
  source: 'https://mp3quran.net',
  attribution: 'التلاوات من mp3quran.net',
  counts: {
    reciters: new Set(editions.map((entry) => entry.name)).size,
    editions: editions.length,
    perAyah: editions.filter((entry) => entry.ayahBase).length
  },
  reciters: editions
}
await writeFile(OUT, `${JSON.stringify(file, null, 2)}\n`, 'utf8')
console.log(JSON.stringify(file.counts))
