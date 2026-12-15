#!/usr/bin/env node
/**
 * Build the series map the lessons screen groups by.
 *
 * Source: the two catalogues he sent (tier one and tier two). Each row is one
 * playlist on one channel, opened and counted by whoever prepared the CSV, so
 * the episode counts here are read from the source rather than guessed.
 *
 * A series carries its own author, separate from the channel it lives on: فاهم
 * بودكاست hosts six different people, and grouping those under one name would
 * mislabel five of them.
 *
 * The CSVs carry no category column, so the category is derived from the series
 * title and, where the channel is one we already know, from that channel's
 * category. Anything that does not match a rule is written as «دروس عامة» and
 * listed on stdout so it can be corrected by hand rather than forced.
 */
import { readFile, writeFile } from 'node:fs/promises'

const SOURCES = [
  '/downloads/arabic-islamic-playlists-33160e15.csv',
  '/downloads/sabil-tier2-series-0571e056.csv'
]
const CHANNELS = new URL('../src/shared/content/channels.json', import.meta.url)
const OUT = new URL('../src/shared/content/series.json', import.meta.url)

/**
 * The categories he named, in the order he reads them, plus the ones the
 * catalogue itself needs: an archive that is entirely عقيدة is not فقه, and a
 * row of recitations is not a lesson. «دروس عامة» is not a category; it is the
 * name we print when nothing we have read explains a series, and the build
 * lists those so they can be labelled by hand instead of quietly piled up.
 */
const CATEGORIES = [
  { name: 'تفسير', words: ['تفسير', 'التفسير', 'آيات', 'سورة', 'القرآن الكريم', 'جزء عم', 'تدبر'] },
  { name: 'تجويد', words: ['تجويد', 'التجويد', 'أحكام التلاوة', 'مخارج', 'القراءات', 'تصحيح تلاوة'] },
  {
    name: 'حديث',
    words: ['حديث', 'الحديث', 'صحيح', 'البخاري', 'مسلم', 'سنن', 'الموطأ', 'موطأ', 'مسند', 'بلوغ المرام', 'رياض الصالحين', 'الأربعين', 'عمدة الأحكام', 'أم زرع']
  },
  { name: 'عقيدة', words: ['عقيدة', 'العقيدة', 'التوحيد', 'أصول الإيمان', 'الإلحاد', 'الملل والنحل', 'القدر', 'أسماء الله'] },
  {
    name: 'فقه',
    words: ['فقه', 'الفقه', 'الطهارة', 'الصلاة', 'الزكاة', 'الصيام', 'الحج', 'العمرة', 'البيوع', 'فتاوى', 'المواريث', 'زاد المستقنع', 'دليل الطالب', 'الروض المربع', 'الملخص الفقهي', 'عمدة الطالب']
  },
  { name: 'سيرة', words: ['سيرة', 'السيرة', 'النبوة', 'الشمائل', 'الخلفاء', 'قصص', 'الصحابة', 'الأنبياء', 'أمهات المؤمنين', 'قدوتك'] },
  {
    name: 'تزكية',
    words: ['تزكية', 'رقائق', 'القلوب', 'منازل', 'مدارج', 'إحياء', 'السلوك', 'الآداب', 'الأخلاق', 'المهلكات', 'القاصدين', 'السير إلى الله', 'الطريق إلى الله', 'داء القلوب']
  },
  { name: 'تلاوات', words: ['تلاوة', 'تلاوات', 'مصحف', 'مرتل', 'مجود'] },
  { name: 'بودكاست', words: ['بودكاست'] }
]

/**
 * Where each person belongs, read from the heading over their entry in the
 * catalogue report he sent (تفسير، تجويد وقراءات، سيرة، حديث، فقه، تزكية،
 * بودكاست). For these people the heading wins over their series titles, because
 * the person who catalogued them read the channel itself, not just its titles.
 * The last four are the tier-one names, whose own archive mixes disciplines, so
 * their titles decide first and the entry here is only the fallback.
 */
const PEOPLE = {
  'الشيخ مصطفى العدوي': { category: 'تفسير', strict: true },
  'الشيخ د. عثمان الخميس': { category: 'تفسير', strict: true },
  'الشيخ د. عبدالكريم الخضير': { category: 'تفسير', strict: true },
  'د. حازم شومان': { category: 'تفسير', strict: true },
  'د. يحيى الغوثاني': { category: 'تجويد', strict: true },
  'فارس عنتر': { category: 'تجويد', strict: true },
  'مؤسسة زاد الرحيل الشرعية': { category: 'تجويد', strict: true },
  'محمد إلهامي': { category: 'سيرة', strict: true },
  'الشيخ محمد الحسن الددو': { category: 'سيرة', strict: true },
  'د. علي محمد الصلابي': { category: 'سيرة', strict: true },
  'الشيخ مشهور حسن آل سلمان': { category: 'حديث', strict: true },
  'الشيخ سعيد الكملي': { category: 'حديث', strict: true },
  'أحمد بن يوسف السيد': { category: 'حديث', strict: true },
  'الشيخ عبد الرزاق بن عبد المحسن البدر': { category: 'حديث', strict: true },
  'د. ماهر ياسين الفحل': { category: 'حديث', strict: true },
  'العلامة صالح بن فوزان الفوزان': { category: 'فقه', strict: true },
  'الشيخ د. عامر بهجت': { category: 'فقه', strict: true },
  'أ.د. سعد بن ناصر الخثلان': { category: 'فقه', strict: true },
  'أ.د. يسري جبر': { category: 'تزكية', strict: true },
  'الشيخ د. وليد بن إدريس المنيسي': { category: 'تزكية', strict: true },
  'م. أيمن عبد الرحيم': { category: 'بودكاست', strict: true },
  'إسلام أون لاين': { category: 'بودكاست', strict: true },
  'بسط بودكاست': { category: 'بودكاست', strict: true },
  'بودكاست مسامرة': { category: 'بودكاست', strict: true },
  'أحمد عامر': { category: 'تفسير', strict: false },
  'أحمد عامر (وعي)': { category: 'تزكية', strict: false },
  'علاء حامد': { category: 'تزكية', strict: false },
  'أمجد سمير': { category: 'تزكية', strict: false },
  'فاهم بودكاست': { category: 'بودكاست', strict: false }
}

const clean = (value) => (value ?? '').trim()

/** A title with the marks and the noise taken out, for comparing two of them. */
function bare(text) {
  return clean(text)
    .replace(/[\u0610-\u061A\u064B-\u065F\u0670\u06D6-\u06ED]/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه')
    .replace(/[«»"()\-–—|،,.:]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

const PEOPLE_BARE = new Map(Object.entries(PEOPLE).map(([name, value]) => [bare(name), value]))

function byTitle(title) {
  const text = bare(title)
  for (const category of CATEGORIES) {
    if (category.words.some((word) => text.includes(bare(word)))) return category.name
  }
  return null
}

function classify(title, author, channelCategory) {
  const person = PEOPLE_BARE.get(bare(author))
  if (person?.strict) return person.category
  const fromTitle = byTitle(title)
  if (fromTitle) return fromTitle
  if (person) return person.category
  if (channelCategory && channelCategory !== 'EXCLUDED') {
    const known = CATEGORIES.find((category) => category.name === channelCategory)
    if (known) return known.name
  }
  return 'دروس عامة'
}

function parseCsv(text) {
  const rows = []
  let field = ''
  let row = []
  let quoted = false
  for (let i = 0; i < text.length; i += 1) {
    const char = text[i]
    if (quoted) {
      if (char === '"' && text[i + 1] === '"') {
        field += '"'
        i += 1
      } else if (char === '"') quoted = false
      else field += char
    } else if (char === '"') quoted = true
    else if (char === ',') {
      row.push(field)
      field = ''
    } else if (char === '\n') {
      row.push(field)
      rows.push(row)
      row = []
      field = ''
    } else if (char !== '\r') field += char
  }
  if (field || row.length) {
    row.push(field)
    rows.push(row)
  }
  const header = rows.shift().map((value) => value.trim())
  return rows.filter((entry) => entry.length > 1).map((entry) => Object.fromEntries(header.map((key, index) => [key, entry[index] ?? ''])))
}

/**
 * Catalogue titles come out with the channel's own housekeeping in them: the
 * person's name repeated, «سلسلة» on the front, a zero-padded episode number.
 * None of that belongs on his screen, so it is taken off here, in one place,
 * rather than patched in the view.
 */
function tidyTitle(raw, author) {
  let title = clean(raw)
  const name = clean(author)
  const segments = title.split(/\s+[-–—]\s+/)
  const kept = segments.filter((segment) => {
    const bare_segment = bare(segment)
    if (!bare_segment) return false
    if (!name) return true
    const bare_name = bare(name)
    return bare_segment !== bare_name && bare_segment !== bare(`الشيخ ${name}`) && bare_segment !== bare(`د. ${name}`)
  })
  title = kept.join(' — ')
  title = title.replace(/^سلسلة\s+/, '')
  title = title.replace(/(^|— )0*\d{2,4}\s+/g, '$1')
  title = title.replace(/\s*\|\s*/g, ' — ')
  title = title.replace(/\s{2,}/g, ' ').trim()
  return title || clean(raw)
}

const channelCategories = new Map()
try {
  const seed = JSON.parse(await readFile(CHANNELS, 'utf8'))
  for (const channel of seed.channels) {
    if (channel.channelId) channelCategories.set(channel.channelId, channel.category ?? null)
  }
} catch {
  // no channel seed yet: every series then falls back to its own title
}

const seen = new Map()
for (const source of SOURCES) {
  let text
  try {
    text = await readFile(source, 'utf8')
  } catch {
    console.log(`skipped (not found): ${source}`)
    continue
  }
  for (const row of parseCsv(text)) {
    const channelId = clean(row['channel_id'])
    const person = clean(row['person']) || clean(row['channel_name'])
    const title = tidyTitle(row['series_title'], person)
    if (!title || !channelId) continue
    // A playlist that is only clips is not a series, whatever it is called.
    if (/مقاطع|شورت|shorts|ريلز|reels/i.test(title)) continue
    const episodes = Number(clean(row['episode_count']).replace(/[^0-9]/g, '')) || 0
    const key = `${channelId}|${bare(title)}`
    const existing = seen.get(key)
    // Near-duplicates merge into the larger one, as he asked.
    if (existing && existing.episodes >= episodes) continue
    seen.set(key, {
      title,
      author: person,
      channelName: clean(row['channel_name']),
      channelId,
      playlistId: (clean(row['playlist_url']).match(/[?&]list=([\w-]+)/) ?? [])[1] ?? null,
      episodes,
      kind: clean(row['playlist_kind']) === 'podcast_episodes' ? 'podcast' : 'videos',
      category: classify(title, person, channelCategories.get(channelId) ?? null)
    })
  }
}

const series = [...seen.values()]
series.sort((a, b) => b.episodes - a.episodes)

const counts = {}
for (const entry of series) counts[entry.category] = (counts[entry.category] ?? 0) + 1

await writeFile(
  OUT,
  `${JSON.stringify(
    {
      note: 'السلاسل من الكتالوجين اللي جابهم صاحب التطبيق. العنوان والمؤلف وعدد الحلقات زي ما في الملف، والتصنيف مشتّق من العنوان ومكان القناة.',
      counts: { series: series.length, people: new Set(series.map((entry) => entry.author)).size, channels: new Set(series.map((entry) => entry.channelId)).size },
      categories: CATEGORIES.map((category) => category.name).filter((name) => counts[name]),
      series
    },
    null,
    2
  )}\n`,
  'utf8'
)

console.log(JSON.stringify({ total: series.length, byCategory: counts }, null, 2))
const unclassified = series.filter((entry) => entry.category === 'دروس عامة')
console.log(`unclassified: ${unclassified.length}`)
for (const entry of unclassified.slice(0, 12)) console.log(`  - ${entry.title} (${entry.author})`)
