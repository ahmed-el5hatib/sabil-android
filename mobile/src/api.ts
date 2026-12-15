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
import { openExternal, readJson, writeJson } from './storage'

/** Matches mobile/package.json; the phone reads it from the app itself. */
export const APP_VERSION = '0.1.0'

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
    version: APP_VERSION,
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

  /* ---- not on the phone yet: the desktop shell owns these today ---- */
  jobs: async () => [],
  positions: async () => [],
  onJobs: noop,
  onTools: noop,
  onUpdate: noop,
  onToolProgress: noop,
  updateState: async () => ({ state: 'idle' as const, version: null })
}

export function installSabilApi(): void {
  window.sabil = api
}
