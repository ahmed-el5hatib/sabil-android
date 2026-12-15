/** A channel the lessons tab reads. A channel is data, never a constant in code. */
export interface Channel {
  id: string
  name: string
  /** The address the app lists from, usually .../videos. */
  url: string
  channelId: string | null
  /**
   * True only when the channel has been checked as the person's own or their
   * institution's. Nothing unverified is presented as theirs.
   */
  verified: boolean
  note: string | null
  /** The name the channel uses itself, when we show an Arabic one. */
  sourceName?: string | null
  /**
   * What the channel actually holds. A reciter channel is recitation of the
   * Quran, not teaching, so it belongs with the mushaf and never in lessons.
   */
  kind?: 'lesson' | 'recitation'
  /** The topic the catalogue lists it under: تفسير، تجويد، سيرة… */
  category?: string | null
  addedAt: number
}

export interface Lesson {
  videoId: string
  title: string
  durationSeconds: number | null
  url: string
}

export interface ChannelLessons {
  channelId: string
  lessons: Lesson[]
  fetchedAt: number | null
  error: string | null
}

export type Quality = 'best' | '1080' | '720' | '480'

export type Theme = 'cream' | 'dark' | 'system'

export interface Settings {
  /** Cream is the default the app opens in; dark is an option. */
  theme: Theme
  downloadDir: string
  quality: Quality
  audioOnly: boolean
  /** Shorts live on their own tab; this only decides whether they are listed too. */
  showShorts: boolean
  maxConcurrent: number
  /** What he said he cares about on first run; editable in settings. */
  interests: string[]
  /** Channels he picked as favourites, by id, which lift their lessons. */
  preferredChannels: string[]
  /** Recitation editions he starred; they float to the top of the list. */
  favouriteReciters: string[]
  ytdlpPath: string | null
  ffmpegPath: string | null
  cookiesFromBrowser: string | null
}

/** One recitation edition: a reciter in a particular rewaya. */
export interface RecitationEdition {
  id: string
  name: string
  rewaya: string
  style: string
  /** Per-ayah files, when the source has them. */
  ayahBase: string | null
  /** Whole-sura files. */
  surahBase: string | null
  suras: number
}

export type JobStatus = 'queued' | 'running' | 'done' | 'failed' | 'stopped'

export interface DownloadJob {
  id: string
  url: string
  title: string
  scope: 'single' | 'playlist'
  quality: Quality
  audioOnly: boolean
  status: JobStatus
  downloaded: number
  total: number | null
  speed: number
  etaSeconds: number | null
  filePath: string | null
  error: string | null
  log: string[]
  createdAt: number
  finishedAt: number | null
}

export interface DownloadRequest {
  url: string
  title: string
  scope: 'single' | 'playlist'
  quality: Quality
  audioOnly: boolean
}

export interface ToolState {
  ytdlp: {
    available: boolean
    path: string | null
    version: string | null
    how: string | null
    trust: 'missing' | 'verified' | 'unverified'
  }
  ffmpeg: { available: boolean; path: string | null }
}

export interface WirdItem {
  text: string
  ref: string
  repeat?: number
}

export interface WirdDay {
  dateKey: string
  verse: WirdItem
  dhikr: WirdItem
  dua: WirdItem
}

export interface DuaCategory {
  id: string
  title: string
  items: WirdItem[]
}

export interface AppState {
  settings: Settings
  tools: ToolState
  channels: Channel[]
  version: string
  platform: NodeJS.Platform
}

/** Where a lesson stopped, so it can carry on from the same place next time. */
export interface PlaybackPosition {
  videoId: string
  title: string
  channel: string | null
  seconds: number
  durationSeconds: number | null
  at: number
}

export interface StreamSource {
  url: string
  local: boolean
  kind: 'audio' | 'video'
}
