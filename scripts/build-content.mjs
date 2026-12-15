/**
 * Builds the offline content the app ships with.
 *
 * Nothing here is typed by hand: every verse comes from the Quran API and every
 * dhikr and dua from Hisn al-Muslim's own published data, each item keeping the
 * reference it came with. Run `npm run content` to regenerate.
 */
import { writeFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const OUT = resolve(dirname(fileURLToPath(import.meta.url)), '../src/shared/content')

const VERSES = [
  '2:152', '2:186', '3:145', '7:43', '10:58', '14:7',
  '16:18', '16:53', '29:69', '65:3', '93:11', '94:6'
]

/** Chapters of Hisn al-Muslim, by the ids its own API publishes. */
const CHAPTERS = {
  dailyDhikr: [130],
  dailyDua: [34, 35, 43, 96, 49, 122, 129],
  categories: {
    exam: [43, 129],
    worry: [34, 35],
    travel: [95, 96, 97],
    gratitude: [130, 122],
    illness: [49, 124]
  }
}

const CATEGORY_TITLES = {
  exam: 'قبل امتحان أو أمر صعب',
  worry: 'همّ أو ضيق',
  travel: 'سفر',
  gratitude: 'شكر وحمد',
  illness: 'مرض'
}

const bare = (text) =>
  String(text ?? '')
    .replace(/[\u064B-\u0652\u0670\u06D6-\u06ED\u0640]/g, '')
    .replace(/^سورة\s*/, '')
    .trim()

const clean = (text) =>
  String(text ?? '')
    .replace(/<[^>]+>/g, '')
    .replace(/\(\(|\)\)/g, '')
    .replace(/\s+/g, ' ')
    .trim()

async function getJson(url) {
  const res = await fetch(url, { headers: { 'user-agent': 'Sabil/0.1 (content build)' } })
  if (!res.ok) throw new Error(`${res.status} from ${url}`)
  return res.json()
}

async function verse(ref) {
  const body = await getJson(`https://api.alquran.cloud/v1/ayah/${ref}/ar.alafasy`)
  const data = body.data
  return {
    text: clean(data.text),
    surah: data.surah.name,
    surahNumber: data.surah.number,
    ayah: data.numberInSurah,
    ref: `${bare(data.surah.name)} ${data.numberInSurah}`
  }
}

const chapterCache = new Map()
async function chapter(id) {
  if (chapterCache.has(id)) return chapterCache.get(id)
  const body = await getJson(`https://www.hisnmuslim.com/api/ar/${id}.json`)
  const [title, items] = Object.entries(body)[0]
  const parsed = {
    id,
    title,
    items: (items ?? []).map((item) => ({
      text: clean(item.ARABIC_TEXT),
      repeat: Number(item.REPEAT) > 0 ? Number(item.REPEAT) : 1,
      ref: `حصن المسلم — ${title}`
    }))
  }
  chapterCache.set(id, parsed)
  return parsed
}

const flat = (chapters) => chapters.flatMap((c) => c.items)

const verses = []
for (const ref of VERSES) verses.push(await verse(ref))

const dailyDhikr = flat(await Promise.all(CHAPTERS.dailyDhikr.map(chapter)))
const dailyDua = flat(await Promise.all(CHAPTERS.dailyDua.map(chapter)))

const categories = []
for (const [id, ids] of Object.entries(CHAPTERS.categories)) {
  const chapters = await Promise.all(ids.map(chapter))
  categories.push({ id, title: CATEGORY_TITLES[id], items: flat(chapters) })
}

await writeFile(
  resolve(OUT, 'wird.json'),
  JSON.stringify(
    {
      source: 'Quran: api.alquran.cloud (ar.alafasy) · Dhikr and dua: Hisn al-Muslim (hisnmuslim.com)',
      generatedAt: new Date().toISOString(),
      verses,
      adhkar: dailyDhikr,
      duas: dailyDua
    },
    null,
    2
  ) + '\n',
  'utf8'
)

await writeFile(
  resolve(OUT, 'duas.json'),
  JSON.stringify({ source: 'Hisn al-Muslim (hisnmuslim.com)', generatedAt: new Date().toISOString(), categories }, null, 2) + '\n',
  'utf8'
)

console.log(
  `verses ${verses.length} · adhkar ${dailyDhikr.length} · duas ${dailyDua.length} · categories ${categories.map((c) => `${c.id}:${c.items.length}`).join(' ')}`
)
