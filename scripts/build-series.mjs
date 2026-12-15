#!/usr/bin/env node
/**
 * Write each channel's series into channels.json.
 *
 * The channel's own /playlists tab is public HTML: it lists the playlists with
 * their ids and titles, no key and no login. We read it once here, at build
 * time, and ship the map, so the app knows a series is a series without
 * needing YouTube at all. Where a channel's playlists page cannot be read, the
 * channel gets no series and the app falls back to reading lesson titles.
 */
import { readFile, writeFile } from 'node:fs/promises'

const PATH = new URL('../src/shared/content/channels.json', import.meta.url)
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124 Safari/537.36'

async function playlistsFor(channelId) {
  const url = `https://www.youtube.com/channel/${channelId}/playlists`
  const response = await fetch(url, { headers: { 'user-agent': UA, 'accept-language': 'ar,en;q=0.8' } })
  if (!response.ok) throw new Error(`${response.status} ${response.statusText}`)
  const html = await response.text()
  const ids = [...html.matchAll(/"playlistId":"(PL[\w-]{10,})"/g)].map((m) => m[1])
  const titles = [...html.matchAll(/"lockupMetadataViewModel":\{"title":\{"content":"(.*?)"/g)].map((m) => m[1])
  const seen = new Set()
  const out = []
  for (let i = 0; i < ids.length; i += 1) {
    if (seen.has(ids[i])) continue
    seen.add(ids[i])
    const title = (titles[i] ?? '').replace(/\\u0026/g, '&').replace(/\\"/g, '"').trim()
    if (!title) continue
    out.push({ id: ids[i], title })
  }
  return out
}

const file = JSON.parse(await readFile(PATH, 'utf8'))
let ok = 0
let failed = 0
for (const channel of file.channels) {
  if (!channel.channelId) continue
  try {
    const series = await playlistsFor(channel.channelId)
    channel.series = series
    ok += 1
    console.log(`${channel.name}: ${series.length} series`)
  } catch (error) {
    channel.series = []
    failed += 1
    console.log(`${channel.name}: could not read playlists (${error.message})`)
  }
  await new Promise((resolve) => setTimeout(resolve, 300))
}
file.seriesNote = 'السلاسل دي مقروءة من صفحة القنوات نفسها على يوتيوب وقت البناء، مش مخمّنة من العناوين.'
await writeFile(PATH, `${JSON.stringify(file, null, 2)}\n`, 'utf8')
console.log(`done: ${ok} channels with series, ${failed} unreadable`)
