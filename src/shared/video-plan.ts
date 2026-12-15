import { isVideoUrl } from './video-hosts.js'

/**
 * The decisions behind a video download, kept away from Electron and from the
 * child process so they can be tested on their own: what the link points at,
 * which format, whether a playlist expands, and which subtitles come along.
 *
 * Everything here is pure. Nothing spawns anything.
 */

export type ContainerKind = 'video' | 'playlist' | 'channel' | 'other'

export interface UrlShape {
  host: string
  /** The URL is a page, so it must never be handed to the plain HTTP downloader. */
  isVideoPage: boolean
  container: ContainerKind
  videoId: string | null
  listId: string | null
  /** A single video that also carries a list: the list stays a separate choice. */
  hasList: boolean
}

const YOUTUBE_HOSTS = ['youtube.com', 'youtube-nocookie.com', 'youtu.be']
const VIDEO_PATH_SEGMENTS = ['shorts', 'live', 'embed', 'v', 'clip', 'e']
const CHANNEL_PATH_SEGMENTS = ['channel', 'c', 'user', 'videos', 'streams', 'featured', 'playlists', 'about']

function bareHost(hostname: string): string {
  return hostname
    .toLowerCase()
    .replace(/^www\./, '')
    .replace(/^m\./, '')
    .replace(/^music\./, '')
}

function isYouTubeHost(host: string): boolean {
  return YOUTUBE_HOSTS.some((known) => host === known || host.endsWith(`.${known}`))
}

function other(raw: string, host: string): UrlShape {
  return { host, isVideoPage: isVideoUrl(raw), container: 'other', videoId: null, listId: null, hasList: false }
}

/**
 * What does this link contain? A watch link that happens to carry `&list=` is
 * still one video: expanding it without being asked is exactly the surprise
 * this classification exists to prevent.
 */
export function classifyUrl(raw: string): UrlShape {
  let url: URL
  try {
    url = new URL(raw.trim())
  } catch {
    return { host: '', isVideoPage: false, container: 'other', videoId: null, listId: null, hasList: false }
  }
  const host = bareHost(url.hostname)
  const listId = url.searchParams.get('list') || null

  if (!isYouTubeHost(host)) {
    const shape = other(raw, host)
    return { ...shape, hasList: Boolean(listId), listId }
  }

  const parts = url.pathname.split('/').filter(Boolean)
  const first = (parts[0] ?? '').toLowerCase()

  if (host === 'youtu.be') {
    const id = parts[0] ?? null
    return {
      host,
      isVideoPage: true,
      container: id ? 'video' : 'other',
      videoId: id,
      listId,
      hasList: Boolean(listId)
    }
  }

  if (first === 'playlist') {
    return { host, isVideoPage: true, container: 'playlist', videoId: null, listId, hasList: true }
  }

  if (first === 'watch') {
    const videoId = url.searchParams.get('v')
    if (videoId) {
      return { host, isVideoPage: true, container: 'video', videoId, listId, hasList: Boolean(listId) }
    }
    if (listId) {
      return { host, isVideoPage: true, container: 'playlist', videoId: null, listId, hasList: true }
    }
    return { host, isVideoPage: true, container: 'other', videoId: null, listId: null, hasList: false }
  }

  if (VIDEO_PATH_SEGMENTS.includes(first) && parts[1]) {
    return { host, isVideoPage: true, container: 'video', videoId: parts[1], listId, hasList: Boolean(listId) }
  }

  if (first.startsWith('@') || CHANNEL_PATH_SEGMENTS.includes(first)) {
    return { host, isVideoPage: true, container: 'channel', videoId: null, listId, hasList: Boolean(listId) }
  }

  return { host, isVideoPage: true, container: 'other', videoId: null, listId, hasList: false }
}

/* ------------------------------------------------------------------ audio */

export type AudioFormat = 'mp3' | 'm4a' | 'native'

export interface AudioChoice {
  /** `native` keeps the original stream, no re-encode and no ffmpeg needed. */
  format: AudioFormat
  bitrateKbps: number
}

export const AUDIO_BITRATES: Record<Exclude<AudioFormat, 'native'>, number[]> = {
  mp3: [128, 192, 256, 320],
  m4a: [128, 192, 256]
}

export const DEFAULT_AUDIO: AudioChoice = { format: 'mp3', bitrateKbps: 192 }

/** Audio needs a re-encode for mp3 and m4a; without ffmpeg only the original stream is honest. */
export function audioFormatsFor(hasFfmpeg: boolean): AudioFormat[] {
  return hasFfmpeg ? ['mp3', 'm4a', 'native'] : ['native']
}

export function normalizeAudioChoice(input: unknown, hasFfmpeg = true): AudioChoice | null {
  if (!input || typeof input !== 'object') return null
  const raw = input as { format?: unknown; bitrateKbps?: unknown }
  const formats = audioFormatsFor(hasFfmpeg)
  const format = formats.includes(raw.format as AudioFormat) ? (raw.format as AudioFormat) : formats[0]
  if (format === 'native') return { format, bitrateKbps: 0 }
  const allowed = AUDIO_BITRATES[format]
  const wanted = Number(raw.bitrateKbps)
  const bitrateKbps = allowed.includes(wanted) ? wanted : 192
  return { format, bitrateKbps }
}

export function audioArgs(audio: AudioChoice | null | undefined): string[] {
  if (!audio) return []
  if (audio.format === 'native') return []
  const allowed = AUDIO_BITRATES[audio.format]
  const bitrate = allowed.includes(audio.bitrateKbps) ? audio.bitrateKbps : 192
  return ['--extract-audio', '--audio-format', audio.format, '--audio-quality', `${bitrate}K`]
}

/** The format selector an audio job uses, whatever the video list was showing. */
export function audioSelector(audio: AudioChoice | null | undefined): string | null {
  if (!audio) return null
  if (audio.format === 'native') return 'bestaudio[ext=m4a]/bestaudio'
  return 'bestaudio/best'
}

/* -------------------------------------------------------------- subtitles */

export interface SubtitleTrack {
  /** yt-dlp language code, e.g. `ar`, `en`, `en-US` */
  code: string
  /** Human name as yt-dlp reports it, e.g. `العربية` */
  name: string
  /** Automatic captions: recognisable, but worse than a real subtitle track. */
  auto: boolean
}

export interface SubtitleChoice {
  langs: string[]
  /** Allow auto-generated captions for the chosen languages. */
  includeAuto: boolean
}

export interface RawSubtitleInfo {
  subtitles?: Record<string, Array<{ name?: string; ext?: string }> | undefined>
  automatic_captions?: Record<string, Array<{ name?: string; ext?: string }> | undefined>
}

const IGNORED_SUBTITLE_CODES = new Set(['live_chat'])

function tracksFrom(
  map: Record<string, Array<{ name?: string }> | undefined> | undefined,
  auto: boolean
): SubtitleTrack[] {
  if (!map) return []
  const tracks: SubtitleTrack[] = []
  for (const [code, entries] of Object.entries(map)) {
    if (!code || IGNORED_SUBTITLE_CODES.has(code)) continue
    if (!Array.isArray(entries) || entries.length === 0) continue
    const name = entries.find((entry) => entry?.name)?.name ?? code
    tracks.push({ code, name: String(name), auto })
  }
  return tracks
}

/**
 * Real subtitle tracks first, then automatic ones. A language that has a real
 * track never also appears as automatic: the real one is strictly better.
 */
export function parseSubtitleTracks(info: RawSubtitleInfo | null | undefined): SubtitleTrack[] {
  if (!info) return []
  const manual = tracksFrom(info.subtitles, false)
  const manualCodes = new Set(manual.map((track) => track.code))
  const auto = tracksFrom(info.automatic_captions, true).filter((track) => !manualCodes.has(track.code))
  // Sorted by language code, not by name: a name sort depends on the machine's
  // locale, and the same video would then list its languages differently.
  const byCode = (a: SubtitleTrack, b: SubtitleTrack) => a.code.localeCompare(b.code)
  return [...manual.sort(byCode), ...auto.sort(byCode)]
}

export function normalizeSubtitleChoice(
  input: unknown,
  available: SubtitleTrack[] = []
): SubtitleChoice | null {
  if (!input || typeof input !== 'object') return null
  const raw = input as { langs?: unknown; includeAuto?: unknown }
  const wanted = Array.isArray(raw.langs)
    ? raw.langs.map((value) => String(value)).filter(Boolean)
    : []
  if (wanted.length === 0) return null
  const known = new Map(available.map((track) => [track.code, track]))
  const langs = [...new Set(wanted)].filter((code) => available.length === 0 || known.has(code))
  if (langs.length === 0) return null
  const includeAuto = Boolean(raw.includeAuto)
  return { langs, includeAuto }
}

export function subtitleArgs(
  choice: SubtitleChoice | null | undefined,
  hasFfmpeg: boolean
): string[] {
  if (!choice || choice.langs.length === 0) return []
  const args = ['--write-subs', '--sub-langs', choice.langs.join(',')]
  if (choice.includeAuto) args.push('--write-auto-subs')
  // Without ffmpeg nothing can be converted, so ask for the web format it serves.
  if (hasFfmpeg) args.push('--sub-format', 'srt', '--convert-subs', 'srt')
  else args.push('--sub-format', 'vtt/best')
  return args
}

/* --------------------------------------------------------------- playlist */

export interface PlaylistEntry {
  /** 1-based position in the list, the number `--playlist-items` uses. */
  index: number
  id: string | null
  title: string
  durationSeconds: number | null
  url: string | null
}

export interface PlaylistSummary {
  title: string
  uploader: string | null
  /** Entries the list reports. When only what we listed is known, this is that count. */
  count: number
  /** False when `count` is a floor rather than the real total. */
  countExact: boolean
  entries: PlaylistEntry[]
  truncated: boolean
}

export interface RawPlaylistInfo {
  _type?: string
  id?: string
  title?: string
  uploader?: string | null
  channel?: string | null
  playlist_count?: number | null
  entries?: Array<{
    id?: string
    title?: string
    duration?: number | null
    url?: string
    webpage_url?: string
    _type?: string
  }> | null
}

export function parsePlaylistDump(
  info: RawPlaylistInfo | null | undefined,
  shownLimit = 50
): PlaylistSummary {
  const rawEntries = Array.isArray(info?.entries) ? info!.entries! : []
  const entries: PlaylistEntry[] = rawEntries.slice(0, Math.max(1, shownLimit)).map((entry, position) => ({
    index: position + 1,
    id: entry?.id ? String(entry.id) : null,
    title: entry?.title ? String(entry.title) : entry?.id ? String(entry.id) : `#${position + 1}`,
    durationSeconds: typeof entry?.duration === 'number' ? entry.duration : null,
    url: entry?.webpage_url ? String(entry.webpage_url) : entry?.url ? String(entry.url) : null
  }))
  const reported = typeof info?.playlist_count === 'number' ? info.playlist_count : null
  const count = reported ?? entries.length
  return {
    title: info?.title ? String(info.title) : 'Playlist',
    uploader: info?.uploader ?? info?.channel ?? null,
    count,
    countExact: reported !== null,
    entries,
    truncated: count > entries.length
  }
}

/** `[1,2,3,5]` becomes `1-3,5`; anything not a positive integer is dropped. */
export function buildItemSpec(indexes: number[]): string | null {
  const clean = [...new Set(indexes.filter((value) => Number.isInteger(value) && value > 0))].sort(
    (a, b) => a - b
  )
  if (clean.length === 0) return null
  const ranges: string[] = []
  let start = clean[0]
  let previous = clean[0]
  for (const value of clean.slice(1)) {
    if (value === previous + 1) {
      previous = value
      continue
    }
    ranges.push(start === previous ? `${start}` : `${start}-${previous}`)
    start = value
    previous = value
  }
  ranges.push(start === previous ? `${start}` : `${start}-${previous}`)
  return ranges.join(',')
}

/** Read a spec back, for validating what a caller stored. */
export function parseItemSpec(spec: string | null | undefined): number[] {
  if (!spec) return []
  const out: number[] = []
  for (const chunk of String(spec).split(',')) {
    const part = chunk.trim()
    const range = /^(\d+)\s*-\s*(\d+)$/.exec(part)
    if (range) {
      const from = Number(range[1])
      const to = Number(range[2])
      if (from < 1 || to < from || to - from > 5000) continue
      for (let value = from; value <= to; value++) out.push(value)
      continue
    }
    const single = /^(\d+)$/.exec(part)
    if (single) out.push(Number(single[1]))
  }
  return [...new Set(out)].sort((a, b) => a - b)
}

export function clampIndexes(indexes: number[], count: number | null): number[] {
  if (!count || count < 1) return buildItemSpec(indexes) ? indexes : []
  return indexes.filter((value) => value >= 1 && value <= count)
}

/* ------------------------------------------------------------------- plan */

export type DownloadScope = 'single' | 'playlist'

export interface DownloadPlan {
  scope: DownloadScope
  /** 1-based positions for a playlist; empty or null means the whole list. */
  items?: number[] | null
  audio?: AudioChoice | null
  subtitles?: SubtitleChoice | null
}

/**
 * The yt-dlp arguments that follow from the plan. A single video is always
 * `--no-playlist`, so a `?list=` on the link cannot expand behind the user's
 * back; a playlist is only ever a playlist because the plan says so.
 */
export function planArgs(plan: DownloadPlan, hasFfmpeg: boolean): string[] {
  const args: string[] = []
  if (plan.scope === 'playlist') {
    args.push('--yes-playlist')
    const spec = buildItemSpec(plan.items ?? [])
    if (spec) args.push('--playlist-items', spec)
  } else {
    args.push('--no-playlist')
  }
  args.push(...audioArgs(plan.audio))
  args.push(...subtitleArgs(plan.subtitles, hasFfmpeg))
  return args
}

/** The quality choices a playlist gets, applied to every item it downloads. */
export type PlaylistQuality = 'best' | '1080' | '720' | '480'

export const PLAYLIST_QUALITIES: PlaylistQuality[] = ['best', '1080', '720', '480']

/**
 * yt-dlp's -f expression for a quality cap. One expression for the whole
 * playlist: yt-dlp applies it to every entry, so item 40 gets the same rule as
 * item 1 instead of whatever the first video happened to offer.
 */
export function qualitySelector(quality: PlaylistQuality): string {
  if (quality === 'best') return 'bestvideo*+bestaudio/best'
  return `bestvideo[height<=${quality}]+bestaudio/best[height<=${quality}]`
}

export function qualityLabel(quality: PlaylistQuality): string {
  return quality === 'best' ? 'أفضل جودة' : `حتى ${quality}p`
}

export function planSummary(plan: DownloadPlan): string {
  const parts: string[] = []
  if (plan.scope === 'playlist') {
    const spec = buildItemSpec(plan.items ?? [])
    parts.push(spec ? `playlist ${spec}` : 'whole playlist')
  }
  if (plan.audio) {
    parts.push(
      plan.audio.format === 'native' ? 'audio, original' : `${plan.audio.format} ${plan.audio.bitrateKbps}k`
    )
  }
  if (plan.subtitles && plan.subtitles.langs.length) {
    parts.push(`subs ${plan.subtitles.langs.join('+')}${plan.subtitles.includeAuto ? ' (auto ok)' : ''}`)
  }
  return parts.join(' · ')
}
