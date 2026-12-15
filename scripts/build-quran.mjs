/**
 * Builds the Quran data the app ships with, from Tanzil's own files.
 *
 * Nothing here is typed by hand and nothing is rewritten: the text is Tanzil's
 * Uthmani text verbatim, and the page, juz and surah boundaries come from
 * Tanzil's metadata file. Only the shape changes, from their formats into one
 * JSON the app can read offline.
 */
import { readFile, writeFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const text = await readFile(resolve(here, '../data/quran/tanzil-uthmani.txt'), 'utf8')
const xml = await readFile(resolve(here, '../data/quran/quran-data.xml'), 'utf8')

const ayahs = []
for (const line of text.split(/\r?\n/)) {
  const clean = line.trim()
  if (!clean || clean.startsWith('#')) continue
  const [sura, aya, ...rest] = clean.split('|')
  const body = rest.join('|').trim()
  if (!sura || !aya || !body) continue
  ayahs.push({ s: Number(sura), a: Number(aya), t: body })
}

const suras = [...xml.matchAll(/<sura\s+([^/>]+)\/>/g)].map(([, attrs]) => {
  const get = (name) => (new RegExp(`${name}="([^"]*)"`).exec(attrs) ?? [])[1]
  return {
    n: Number(get('index')),
    name: get('name'),
    tname: get('tname'),
    ayahs: Number(get('ayas')),
    start: Number(get('start')),
    type: get('type')
  }
})

/**
 * Tanzil marks a page by the ayah it begins with (sura/aya), not by a global
 * index, so each boundary is resolved against the sura start offsets.
 */
const suraStart = new Map(suras.map((sura) => [sura.n, sura.start]))
const globalIndex = (sura, aya) => (suraStart.get(sura) ?? 0) + aya - 1

const pages = [...xml.matchAll(/<page\s+([^/>]+)\/>/g)].map(([, attrs]) => {
  const get = (name) => (new RegExp(`${name}="([^"]*)"`).exec(attrs) ?? [])[1]
  return { n: Number(get('index')), start: globalIndex(Number(get('sura')), Number(get('aya'))) }
})
pages.forEach((page, index) => {
  const next = pages[index + 1]
  page.end = next ? next.start - 1 : ayahs.length - 1
})

const juzs = [...xml.matchAll(/<juz\s+([^/>]+)\/>/g)].map(([, attrs]) => {
  const get = (name) => (new RegExp(`${name}="([^"]*)"`).exec(attrs) ?? [])[1]
  return { n: Number(get('index')), start: globalIndex(Number(get('sura')), Number(get('aya'))) }
})

if (suras.length !== 114) throw new Error(`expected 114 suras, got ${suras.length}`)
if (pages.length !== 604) throw new Error(`expected 604 pages, got ${pages.length}`)
if (ayahs.length !== 6236) throw new Error(`expected 6236 ayahs, got ${ayahs.length}`)

const out = {
  source: {
    text: 'Tanzil Uthmani text v1.1 (Feb 2021), CC BY 3.0, unmodified',
    meta: 'Tanzil quran-data.xml (CC BY), page and juz boundaries',
    url: 'https://tanzil.net/download/'
  },
  suras,
  pages,
  juzs,
  ayahs
}

await writeFile(resolve(here, '../src/shared/content/quran.json'), `${JSON.stringify(out)}\n`)
console.log(`quran.json: ${ayahs.length} ayahs, ${pages.length} pages, ${suras.length} suras`)
