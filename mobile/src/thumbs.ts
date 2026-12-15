/**
 * A real picture for a series, fetched once and kept.
 *
 * A playlist has no thumbnail of its own that we can ask for without a key, but
 * YouTube's oEmbed endpoint answers with the series' title, channel and the
 * picture of its first video. It is a public JSON endpoint, it needs no key, and
 * the answer is cached so a series is asked about once, not on every scroll.
 */
import { readJson, writeJson } from './storage'

interface Entry {
  url: string
  at: number
}

const KEY = 'sabil.thumbs'
const MONTH = 1000 * 60 * 60 * 24 * 30

let cache: Record<string, Entry> | null = null

function all(): Record<string, Entry> {
  if (cache) return cache
  cache = readJson<Record<string, Entry>>(KEY, {})
  return cache
}

export async function thumbnailFor(playlistId: string): Promise<string | null> {
  if (!playlistId) return null
  const known = all()[playlistId]
  if (known && Date.now() - known.at < MONTH) return known.url || null

  const native = window.SabilNative
  if (!native?.httpGet) return known?.url || null

  const endpoint =
    'https://www.youtube.com/oembed?format=json&url=' +
    encodeURIComponent(`https://www.youtube.com/playlist?list=${playlistId}`)
  const body = native.httpGet(endpoint)
  if (!body) return known?.url || null

  try {
    const parsed = JSON.parse(body) as { thumbnail_url?: string }
    const url = typeof parsed.thumbnail_url === 'string' ? parsed.thumbnail_url : ''
    all()[playlistId] = { url, at: Date.now() }
    writeJson(KEY, all())
    return url || null
  } catch {
    return known?.url || null
  }
}
