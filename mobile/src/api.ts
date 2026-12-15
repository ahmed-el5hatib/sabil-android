/**
 * The phone's side of `window.sabil`.
 *
 * The desktop renderer talks to Electron over IPC. The same components run
 * here, so this file answers the same calls from the shared core: the same
 * content files, the same wird rules, the same settings shape. Nothing in here
 * is a second copy of the data layer — it is the adapter, and the rules live in
 * src/shared.
 */
import type { AppState, Channel, DuaCategory, Settings, WirdDay } from '../../src/shared/types'
import type { WirdLog, WirdItemKey } from '../../src/shared/wird'
import { dateKey, streak, toggleItem, wirdFor } from '../../src/shared/wird'
import { defaultSettings, normalizeSettings } from '../../src/shared/settings'
import channelsContent from '../../src/shared/content/channels.json'
import duasContent from '../../src/shared/content/duas.json'
import seriesContent from '../../src/shared/content/series.json'
import wirdContent from '../../src/shared/content/wird.json'
import { openExternal, readJson, watchClicks, writeJson } from './storage'
import { thumbnailFor } from './thumbs'
import pkg from '../package.json'
import { RECITERS } from './player/queue'

/** One version, read from the project itself so it cannot drift from the APK. */
export const APP_VERSION: string = pkg.version

/** What Android says is installed: the number the update check actually uses. */
function installedVersion(): string {
  try {
    const told = window.SabilNative?.appVersion?.()
    return told && told.length > 0 ? told : APP_VERSION
  } catch {
    return APP_VERSION
  }
}

const SETTINGS_KEY = 'sabil.settings'
const WIRD_LOG_KEY = 'sabil.wird-log'

/**
 * Android has no yt-dlp and no ffmpeg, so nothing on this device can download
 * a lesson. Saying so plainly beats an empty panel that looks broken.
 */
const NO_TOOLS = {
  ytdlp: { available: false, path: null, version: null, how: null, trust: 'missing' as const },
  ffmpeg: { available: false, path: null }
}

interface SeedChannel {
  id?: string
  name: string
  url?: string
  channelId?: string | null
  verified?: boolean
  note?: string | null
  sourceName?: string | null
  kind?: 'lesson' | 'recitation'
  category?: string | null
  addedAt?: number
}

function channels(): Channel[] {
  return (channelsContent.channels as SeedChannel[]).map((entry, index) => ({
    id: entry.id ?? `seed-${index}`,
    name: entry.name,
    url: entry.url ?? '',
    channelId: entry.channelId ?? null,
    verified: entry.verified === true,
    note: entry.note ?? (entry.verified === true ? null : 'لسه بيتحقق'),
    sourceName: entry.sourceName ?? null,
    kind: entry.kind ?? 'lesson',
    category: entry.category ?? null,
    addedAt: entry.addedAt ?? 0
  }))
}

/** Downloads belong to a folder; on the phone there is none yet. */
const DOWNLOAD_DIR = ''

function settings(): Settings {
  return normalizeSettings(readJson<Partial<Settings>>(SETTINGS_KEY, {}), DOWNLOAD_DIR)
}

function saveSettings(patch: Partial<Settings>): Settings {
  const next = normalizeSettings({ ...settings(), ...patch }, DOWNLOAD_DIR)
  writeJson(SETTINGS_KEY, next)
  return next
}

function log(): WirdLog {
  const stored = readJson<WirdLog>(WIRD_LOG_KEY, { days: {} })
  return stored && typeof stored.days === 'object' && stored.days !== null ? stored : { days: {} }
}

const noop = (): (() => void) => () => {}

const api = {
  initialTab: null,
  autoPlay: null,
  localTest: null,

  state: async (): Promise<AppState> => ({
    settings: settings(),
    tools: NO_TOOLS,
    channels: channels(),
    version: installedVersion(),
    platform: 'android' as AppState['platform']
  }),

  wird: async (): Promise<WirdDay> => wirdFor(wirdContent),

  duas: async (): Promise<DuaCategory[]> => duasContent.categories as DuaCategory[],

  /** The catalogue the landing screen browses: series, by category and teacher. */
  series: async () => seriesContent,

  wirdLog: async () => {
    const data = log()
    return { days: data.days, streak: streak(data, dateKey()) }
  },

  wirdToggle: async (day: string, item: WirdItemKey, done: boolean) => {
    const data = toggleItem(log(), day, item, done)
    writeJson(WIRD_LOG_KEY, data)
    return { days: data.days, streak: streak(data, dateKey()) }
  },

  updateSettings: async (patch: Partial<Settings>): Promise<Settings> => saveSettings(patch),

  openExternal: async (url: string): Promise<void> => openExternal(url),

  /* ---- what the phone can answer from its own bundle ---- */
  reciters: async () => ({ reciters: RECITERS }),

  /* ---- not on the phone yet: the desktop shell owns these today ----
   * Every one of them answers instead of throwing: a shared screen that asks for
   * something the phone cannot do should read as empty, not break the screen. */
  jobs: async () => [],
  positions: async () => [],
  lessons: async () => ({ lessons: [], engine: false }),
  lessonsIndex: async () => ({ channels: [], engine: false }),
  seriesLessons: async () => ({ lessons: [], engine: false }),
  mushafMeta: async () => ({ pages: 0, available: false }),
  mushafPage: async () => ({ page: 0, lines: [], available: false }),
  mushafOpen: async () => ({ available: false }),
  mushafSearch: async () => ({ results: [], available: false }),
  mushafBookmark: async () => ({ ok: false }),
  suraPages: async () => ({ pages: [], available: false }),
  playlists: async () => [],
  playlistCreate: async () => ({ playlists: [] }),
  playlistAdd: async () => ({ playlists: [] }),
  playlistDelete: async () => ({ playlists: [] }),
  playlistRename: async () => ({ playlists: [] }),
  playlistImport: async () => ({ playlists: [] }),
  playlistCode: async () => ({ code: '' }),
  khatmas: async () => [],
  khatmaCreate: async () => ({ khatmas: [] }),
  khatmaApply: async () => ({ khatmas: [] }),
  khatmaPage: async () => ({ available: false }),
  khatmaCode: async () => ({ code: '' }),
  startDownload: async () => ({ ok: false, message: 'النزول مش على الموبايل لسه' }),
  stopDownload: async () => ({ ok: false }),
  retryDownload: async () => ({ ok: false }),
  removeDownload: async () => ({ ok: false }),
  reciteDownload: async () => ({ ok: false, message: 'النزول مش على الموبايل لسه' }),
  recitePlan: async () => ({ plan: [] }),
  stream: async () => ({ url: null }),
  savePosition: async () => ({ ok: false }),
  saveImage: async () => ({ ok: false }),
  reveal: async () => ({ ok: false }),
  openFile: async () => ({ ok: false }),
  chooseFolder: async () => ({ path: null }),
  addChannel: async () => ({ channels: [] }),
  removeChannel: async () => ({ channels: [] }),
  installTool: async () => ({ ok: false, message: 'مش على الموبايل' }),
  installUpdate: async () => ({ ok: false }),
  reportDump: async () => ({ ok: false }),
  onJobs: noop,
  onTools: noop,
  onUpdate: noop,
  onToolProgress: noop,
  updateState: async () => ({ state: 'idle' as const, version: null })
}

/** What the Android shell says about the update check. */
export interface UpdateStatus {
  status: 'available' | 'latest' | 'error'
  version?: string
  notes?: string
  message?: string
}

/**
 * The check itself lives in the shell (it needs the network and the installer),
 * so the screen listens for its answer here. Returns the unsubscribe.
 */
export function onUpdateResult(handler: (status: UpdateStatus) => void): () => void {
  window.__sabilUpdate = (json: string): void => {
    try {
      handler(JSON.parse(json) as UpdateStatus)
    } catch {
      handler({ status: 'error', message: 'حصلت مشكلة في قراءة رد التحديث.' })
    }
  }
  return () => {
    window.__sabilUpdate = null
  }
}

/** False in a browser preview: only the phone can look for and install an update. */
export const canCheckUpdate = (): boolean => typeof window.SabilNative?.checkUpdate === 'function'

export function checkForUpdate(): void {
  window.SabilNative?.checkUpdate?.()
}

export function installSabilApi(): void {
  window.sabil = api
  // The row he taps tells the player what the lesson is called.
  watchClicks()
  // Shared rows ask for a picture only if someone can answer; on the desktop
  // nothing answers, so the desktop rows look exactly as they did.
  ;(window as unknown as { SabilThumbnail?: (id: string) => Promise<string | null> }).SabilThumbnail =
    thumbnailFor
}
