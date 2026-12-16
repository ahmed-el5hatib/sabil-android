/**
 * Public YouTube listing for Android using native CORS-free HTTPS GET.
 *
 * Parses YouTube's public HTML (ytInitialData) and Atom feeds so channel & series
 * listings load directly on the phone without yt-dlp and stay cached offline.
 */
import { extractArchiveId, parseArchiveAudioMetadata } from '@core/src/shared/archive'
import { parseChannelInput } from '@core/src/shared/channels'
import { isYouTubeUrl } from '@core/src/shared/directory'
import { extractRssFeedTitle, parsePodcastRss } from '@core/src/shared/rss'
import type { Channel, Lesson } from '@core/src/shared/types'
import { readJson, writeJson } from './storage'

const CACHE_KEY = 'sabil.yt.cache'
const CACHE_TTL_MS = 12 * 60 * 60 * 1000

interface CacheRecord {
  fetchedAt: number
  lessons: Lesson[]
}

function loadCache(): Record<string, CacheRecord> {
  return readJson<Record<string, CacheRecord>>(CACHE_KEY, {})
}

function saveCache(key: string, lessons: Lesson[]): void {
  const all = loadCache()
  all[key] = { fetchedAt: Date.now(), lessons }
  // Cap cache size to 40 most recent lists so SharedPreferences stays compact.
  const entries = Object.entries(all).sort((a, b) => b[1].fetchedAt - a[1].fetchedAt).slice(0, 40)
  writeJson(CACHE_KEY, Object.fromEntries(entries))
}

function nativeGet(url: string): string {
  try {
    return window.SabilNative?.httpGet?.(url) ?? ''
  } catch {
    return ''
  }
}

function decodeXml(text: string): string {
  return text
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&apos;/g, "'")
}

function parseAtom(xml: string, limit: number): Lesson[] {
  const out: Lesson[] = []
  const seen = new Set<string>()
  const re = /<entry>([\s\S]*?)<\/entry>/g
  let m: RegExpExecArray | null
  while ((m = re.exec(xml)) !== null && out.length < limit) {
    const block = m[1]
    const id = /<yt:videoId>([^<]+)<\/yt:videoId>/.exec(block)?.[1]?.trim()
    if (!id || seen.has(id)) continue
    seen.add(id)
    const title = decodeXml(/<title>([\s\S]*?)<\/title>/.exec(block)?.[1]?.trim() || id)
    out.push({ videoId: id, title, durationSeconds: null, url: `https://www.youtube.com/watch?v=${id}` })
  }
  return out
}

function parseDuration(label: string): number | null {
  const clean = label.trim().replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
  const parts = clean.split(':').map(Number)
  if (parts.length < 2 || parts.length > 3 || parts.some((n) => !Number.isFinite(n))) return null
  if (parts.length === 2) return parts[0] * 60 + parts[1]
  return parts[0] * 3600 + parts[1] * 60 + parts[2]
}

function lockupDuration(vm: Record<string, unknown>): string {
  const img = vm.contentImage as { thumbnailViewModel?: { overlays?: Array<Record<string, unknown>> } } | undefined
  const overlays = img?.thumbnailViewModel?.overlays
  if (!Array.isArray(overlays)) return ''
  for (const ov of overlays) {
    const bottom = ov?.thumbnailBottomOverlayViewModel as { badges?: Array<{ thumbnailBadgeViewModel?: { text?: string } }> } | undefined
    const t = bottom?.badges?.[0]?.thumbnailBadgeViewModel?.text
    if (typeof t === 'string' && t.trim()) return t
  }
  return ''
}

function extractLessonsFromData(data: unknown, keys: string[], limit: number): Lesson[] {
  const renderers: Array<Record<string, unknown>> = []
  collectRenderers(data, [...keys, 'lockupViewModel'], renderers)
  const out: Lesson[] = []
  const seen = new Set<string>()
  for (const r of renderers) {
    let videoId = ''
    let title = ''
    let durationSeconds: number | null = null
    if (typeof r.videoId === 'string') {
      videoId = r.videoId
      title = textOf(r.title).trim() || videoId
      const sec = typeof r.lengthSeconds === 'string' ? Number(r.lengthSeconds) : parseDuration(textOf(r.lengthText))
      durationSeconds = Number.isFinite(sec) && Number(sec) > 0 ? Number(sec) : null
    } else if (r.contentType === 'LOCKUP_CONTENT_TYPE_VIDEO') {
      const cmd = (r.rendererContext as { commandContext?: { onTap?: { innertubeCommand?: { watchEndpoint?: { videoId?: string } } } } } | undefined)
        ?.commandContext?.onTap?.innertubeCommand?.watchEndpoint?.videoId
      videoId = typeof r.contentId === 'string' && r.contentId.length === 11 ? r.contentId : typeof cmd === 'string' ? cmd : ''
      const meta = (r.metadata as { lockupMetadataViewModel?: { title?: { content?: string } } } | undefined)?.lockupMetadataViewModel
      title = (meta?.title?.content ?? '').trim() || videoId
      durationSeconds = parseDuration(lockupDuration(r))
    }
    if (!videoId || seen.has(videoId)) continue
    seen.add(videoId)
    out.push({ videoId, title, durationSeconds, url: `https://www.youtube.com/watch?v=${videoId}` })
    if (out.length >= limit) break
  }
  return out
}

function extractYtInitialData(html: string): unknown | null {
  const markers = ['var ytInitialData = ', 'window["ytInitialData"] = ', 'ytInitialData = ']
  for (const marker of markers) {
    const at = html.indexOf(marker)
    if (at === -1) continue
    const start = html.indexOf('{', at)
    if (start === -1) continue
    let depth = 0
    let inStr = false
    let esc = false
    for (let i = start; i < html.length; i++) {
      const ch = html[i]
      if (inStr) {
        if (esc) esc = false
        else if (ch === '\\') esc = true
        else if (ch === '"') inStr = false
      } else {
        if (ch === '"') inStr = true
        else if (ch === '{') depth++
        else if (ch === '}') {
          depth--
          if (depth === 0) {
            try {
              return JSON.parse(html.slice(start, i + 1))
            } catch {
              return null
            }
          }
        }
      }
    }
  }
  return null
}

function collectRenderers(node: unknown, keys: string[], out: Array<Record<string, unknown>>): void {
  if (!node || typeof node !== 'object') return
  if (Array.isArray(node)) {
    for (const item of node) collectRenderers(item, keys, out)
    return
  }
  const rec = node as Record<string, unknown>
  for (const k of keys) {
    if (rec[k] && typeof rec[k] === 'object') out.push(rec[k] as Record<string, unknown>)
  }
  for (const v of Object.values(rec)) collectRenderers(v, keys, out)
}

function textOf(obj: unknown): string {
  if (!obj || typeof obj !== 'object') return ''
  const rec = obj as { simpleText?: string; runs?: Array<{ text?: string }> }
  if (typeof rec.simpleText === 'string') return rec.simpleText
  if (Array.isArray(rec.runs)) return rec.runs.map((r) => r.text ?? '').join('')
  return ''
}

export async function fetchPlaylistLessons(playlistId: string, limit = 80, force = false): Promise<Lesson[]> {
  const key = `pl:${playlistId}`
  const cached = loadCache()[key]
  if (!force && cached && cached.lessons.length > 0 && Date.now() - cached.fetchedAt < CACHE_TTL_MS) {
    return cached.lessons
  }

  const html = nativeGet(`https://www.youtube.com/playlist?list=${encodeURIComponent(playlistId)}&hl=ar`)
  if (html) {
    const data = extractYtInitialData(html)
    if (data) {
      const out = extractLessonsFromData(data, ['playlistVideoRenderer'], limit)
      if (out.length > 0) {
        saveCache(key, out)
        return out
      }
    }
  }

  const xml = nativeGet(`https://www.youtube.com/feeds/videos.xml?playlist_id=${encodeURIComponent(playlistId)}`)
  if (xml) {
    const parsed = parseAtom(xml, limit)
    if (parsed.length > 0) {
      saveCache(key, parsed)
      return parsed
    }
  }

  if (cached && cached.lessons.length > 0) return cached.lessons
  throw new Error('مش قادرين نجيب الحلقات دلوقتي. اتأكد من النت أو شغّل السلسلة على طول.')
}

export async function fetchRssLessonsMobile(rssUrl: string, limit = 120, force = false): Promise<Lesson[]> {
  let hash = 2166136261
  for (let i = 0; i < rssUrl.length; i++) hash = Math.imul(hash ^ rssUrl.charCodeAt(i), 16777619) >>> 0
  const key = `rss:${hash.toString(36)}`
  const cached = loadCache()[key]
  if (!force && cached && cached.lessons.length > 0 && Date.now() - cached.fetchedAt < CACHE_TTL_MS) {
    return cached.lessons
  }

  const xml = nativeGet(rssUrl)
  if (xml) {
    const parsed = parsePodcastRss(xml, Math.max(1, Math.min(200, limit)))
    if (parsed.length > 0) {
      saveCache(key, parsed)
      return parsed
    }
  }

  if (cached && cached.lessons.length > 0) return cached.lessons
  throw new Error(
    window.SabilNative
      ? 'مش قادرين نجيب حلقات البودكاست الصوتي دلوقتي. اتأكد من النت وجرّب تاني.'
      : 'معاينة المتصفح مش بتسحب روابط RSS الخارجية؛ بتشتغل على تطبيق أندرويد.'
  )
}

export async function fetchArchiveLessonsMobile(archiveId: string, limit = 200, force = false): Promise<Lesson[]> {
  const cleanId = String(archiveId ?? '').trim()
  const key = `archive:${cleanId}`
  const cached = loadCache()[key]
  if (!force && cached && cached.lessons.length > 0 && Date.now() - cached.fetchedAt < CACHE_TTL_MS) {
    return cached.lessons
  }

  const metaUrl = `https://archive.org/metadata/${encodeURIComponent(cleanId)}`
  let rawText = nativeGet(metaUrl)
  if (!rawText) {
    try {
      const res = await fetch(metaUrl)
      if (res.ok) rawText = await res.text()
    } catch {
      // ignore
    }
  }
  if (rawText) {
    try {
      const parsed = parseArchiveAudioMetadata(cleanId, JSON.parse(rawText), limit)
      if (parsed.length > 0) {
        saveCache(key, parsed)
        return parsed
      }
    } catch {
      // fall through
    }
  }

  if (cached && cached.lessons.length > 0) return cached.lessons
  throw new Error('مش قادرين نجيب حلقات الدورة الصوتية من Archive.org دلوقتي. اتأكد من النت وجرّب تاني.')
}

export async function fetchChannelLessonsMobile(
  channel: Channel,
  limit = 40,
  force = false
): Promise<{ channelId: string; lessons: Lesson[]; fetchedAt: number | null; error: string | null }> {
  // Archive.org direct licensed audio course (screen-off playback & offline download!)
  const archiveId = extractArchiveId(channel.url)
  if (archiveId) {
    try {
      const lessons = await fetchArchiveLessonsMobile(archiveId, Math.max(limit, 200), force)
      return { channelId: channel.id, lessons, fetchedAt: Date.now(), error: null }
    } catch (err) {
      return {
        channelId: channel.id,
        lessons: [],
        fetchedAt: null,
        error: err instanceof Error ? err.message : 'مش قادرين نجيب حلقات الدورة الصوتية دلوقتي.'
      }
    }
  }

  // Official Podcast RSS feed (direct audio — screen-off playback & offline downloads!)
  if (channel.url && !isYouTubeUrl(channel.url)) {
    try {
      const lessons = await fetchRssLessonsMobile(channel.url, Math.max(limit, 100), force)
      return { channelId: channel.id, lessons, fetchedAt: Date.now(), error: null }
    } catch (err) {
      return {
        channelId: channel.id,
        lessons: [],
        fetchedAt: null,
        error: err instanceof Error ? err.message : 'مش قادرين نجيب حلقات البودكاست دلوقتي.'
      }
    }
  }

  const plMatch = /[?&]list=([\w-]{10,})/.exec(channel.url)
  if (plMatch) {
    try {
      const lessons = await fetchPlaylistLessons(plMatch[1], limit, force)
      return { channelId: channel.id, lessons, fetchedAt: Date.now(), error: null }
    } catch (err) {
      return {
        channelId: channel.id,
        lessons: [],
        fetchedAt: null,
        error: err instanceof Error ? err.message : 'مش قادرين نجيب دروس القائمة دلوقتي.'
      }
    }
  }

  const key = `ch:${channel.id}`
  const cached = loadCache()[key]
  if (!force && cached && cached.lessons.length > 0 && Date.now() - cached.fetchedAt < CACHE_TTL_MS) {
    return { channelId: channel.id, lessons: cached.lessons, fetchedAt: cached.fetchedAt, error: null }
  }

  if (channel.url || channel.channelId) {
    const pageUrl = channel.channelId
      ? `https://www.youtube.com/channel/${channel.channelId}/videos`
      : channel.url.endsWith('/videos')
        ? channel.url
        : `${channel.url.replace(/\/+$/, '')}/videos`
    const html = nativeGet(`${pageUrl}?hl=ar`)
    if (html) {
      const data = extractYtInitialData(html)
      if (data) {
        const out = extractLessonsFromData(data, ['videoRenderer'], limit)
        if (out.length > 0) {
          saveCache(key, out)
          return { channelId: channel.id, lessons: out, fetchedAt: Date.now(), error: null }
        }
      }
    }
  }

  const feedUrl = channel.channelId
    ? `https://www.youtube.com/feeds/videos.xml?channel_id=${encodeURIComponent(channel.channelId)}`
    : ''
  if (feedUrl) {
    const xml = nativeGet(feedUrl)
    if (xml) {
      const parsed = parseAtom(xml, limit)
      if (parsed.length > 0) {
        saveCache(key, parsed)
        return { channelId: channel.id, lessons: parsed, fetchedAt: Date.now(), error: null }
      }
    }
  }

  if (cached && cached.lessons.length > 0) {
    return { channelId: channel.id, lessons: cached.lessons, fetchedAt: cached.fetchedAt, error: null }
  }
  return {
    channelId: channel.id,
    lessons: [],
    fetchedAt: null,
    error: window.SabilNative
      ? 'مش قادرين نجيب الدروس دلوقتي. اتأكد من الاتصال بالإنترنت وجرّب تاني.'
      : 'معاينة المتصفح مش بتسحب قوائم يوتيوب؛ بتشتغل على تطبيق أندرويد.'
  }
}

export function buildUserChannel(rawInput: string): Channel {
  const parsed = parseChannelInput(rawInput)
  let name = parsed.fallbackName
  let channelId = parsed.channelId

  // Fetch the real Arabic title when running inside Android's native bridge.
  if (parsed.kind === 'rss') {
    const xml = nativeGet(parsed.url)
    const feedTitle = xml ? extractRssFeedTitle(xml) : null
    if (feedTitle) name = feedTitle
    return {
      id: parsed.id,
      name,
      url: parsed.url,
      channelId: null,
      verified: false,
      userAdded: true,
      note: 'بودكاست صوتي أضفته بنفسك',
      kind: 'lesson',
      category: 'بودكاست',
      person: name,
      addedAt: Date.now()
    }
  }

  const html = nativeGet(`${parsed.url}${parsed.url.includes('?') ? '&' : '?'}hl=ar`)
  if (html) {
    if (parsed.kind === 'channel' && !channelId) {
      const cid = /"externalId":"(UC[\w-]{20,})"/.exec(html) ?? /"channelId":"(UC[\w-]{20,})"/.exec(html)
      if (cid) channelId = cid[1]
    }
    const titleMatch = /<meta property="og:title" content="([^"]+)"/.exec(html) ?? /<title>([^<]+)<\/title>/.exec(html)
    if (titleMatch) {
      const clean = decodeXml(titleMatch[1]).replace(/\s*-\s*YouTube\s*$/i, '').trim()
      if (clean && clean !== 'YouTube') name = clean
    }
  }

  return {
    id: parsed.kind === 'playlist' ? parsed.id : (channelId ?? parsed.id),
    name,
    url: parsed.url,
    channelId,
    verified: false,
    userAdded: true,
    note: parsed.kind === 'playlist' ? 'قائمة تشغيل أضفتها بنفسك' : 'قناة أضفتها بنفسك',
    kind: 'lesson',
    category: 'قنواتك',
    person: name,
    addedAt: Date.now()
  }
}
