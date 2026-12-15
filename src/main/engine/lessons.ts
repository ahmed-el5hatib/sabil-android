import type { Channel, Lesson } from '../../shared/types.js'
import { listPlaylistInfo, type YtDlpTool } from './ytdlp.js'

/**
 * The address the app lists a channel from.
 *
 * `…/videos` is the tab a channel keeps its uploads on. Shorts live on their
 * own tab, so a lessons list built from here does not pick them up unless the
 * shorts list is asked for on purpose.
 */
export function channelFeedUrl(channel: Channel, shorts = false): string {
  const tab = shorts ? 'shorts' : 'videos'
  if (channel.channelId) return `https://www.youtube.com/channel/${channel.channelId}/${tab}`
  const base = channel.url.replace(/\/+$/, '').replace(/\/(videos|shorts|streams|featured)$/, '')
  return `${base}/${tab}`
}

export interface LessonsOptions {
  tool: YtDlpTool
  cookiesFromBrowser?: string | null
  /** How many of the newest uploads to list. */
  limit?: number
  includeShorts?: boolean
}

/**
 * Read a channel's newest uploads without downloading anything and without an
 * API key: yt-dlp lists the tab, we keep the ids and titles.
 */
/** Bumped when the way lessons are listed changes, so old caches are ignored. */
export const LESSONS_CACHE_VERSION = 2

export async function fetchChannelLessons(channel: Channel, options: LessonsOptions): Promise<Lesson[]> {
  const limit = Math.max(1, Math.min(50, options.limit ?? 20))
  const lists: string[] = [channelFeedUrl(channel, false)]
  if (options.includeShorts) lists.push(channelFeedUrl(channel, true))

  const lessons: Lesson[] = []
  const seen = new Set<string>()
  const titles = new Set<string>()
  let lastError: Error | null = null

  for (const url of lists) {
    try {
      const summary = await listPlaylistInfo(url, {
        tool: options.tool,
        cookiesFromBrowser: options.cookiesFromBrowser ?? null,
        previewLimit: limit,
        ffmpegAvailable: false
      })
      for (const entry of summary.entries) {
        if (!entry.id || seen.has(entry.id)) continue
        // A course tab fills with clips otherwise: the newest item on some of
        // these channels is under a minute. Keep lessons, drop the clips, and
        // drop a repeated upload of the same title.
        if (typeof entry.durationSeconds === 'number' && entry.durationSeconds > 0 && entry.durationSeconds < 150) continue
        const titleKey = (entry.title ?? '').trim()
        if (titleKey && titles.has(titleKey)) continue
        if (titleKey) titles.add(titleKey)
        seen.add(entry.id)
        lessons.push({
          videoId: entry.id,
          title: entry.title,
          durationSeconds: entry.durationSeconds,
          url: entry.url ?? `https://www.youtube.com/watch?v=${entry.id}`
        })
      }
    } catch (err) {
      lastError = err instanceof Error ? err : new Error(String(err))
    }
  }

  if (lessons.length === 0 && lastError) throw lastError
  return lessons
}

/** Resolve a channel's display name and id from a link or a handle. */
export async function describeChannel(input: string, tool: YtDlpTool): Promise<Channel> {
  const raw = input.trim()
  const fromChannelUrl = /youtube\.com\/channel\/(UC[\w-]{20,})/.exec(raw)
  const url = /^https?:\/\//i.test(raw)
    ? raw
    : `https://www.youtube.com/${raw.startsWith('@') ? raw : `@${raw}`}`

  const summary = await listPlaylistInfo(`${url.replace(/\/+$/, '')}/videos`, {
    tool,
    previewLimit: 1,
    ffmpegAvailable: false
  })
  const name = summary.title.replace(/\s*-\s*(Videos|فيديوهات)\s*$/i, '').trim()
  return {
    id: fromChannelUrl ? fromChannelUrl[1] : url,
    name: name || url,
    url: `${url.replace(/\/+$/, '')}/videos`,
    channelId: fromChannelUrl ? fromChannelUrl[1] : null,
    verified: false,
    note: null,
    addedAt: Date.now()
  }
}
