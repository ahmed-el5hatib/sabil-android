/**
 * Android adapter for `window.sabil` — powered 100% by the single-source `@core/src/shared/*`.
 *
 * Every shared screen (Landing, Mushaf, Home/Wird, Khatma, Duas) calls this exact
 * API contract with zero duplicated data layer or business rules.
 */
import type {
  AdhkarCategory,
  AppState,
  Channel,
  DuaCategory,
  HadithBookId,
  LibraryBook,
  LibraryHadith,
  LibraryInfo,
  LibrarySearchResult,
  PlaybackPosition,
  RecitationEdition,
  Reflection,
  Settings,
  TafsirAyahResult,
  TafsirBookId,
  TafsirSearchResult,
  WirdDay
} from '@core/src/shared/types'
import { buildBackupPayload, parseBackupJson } from '@core/src/shared/backup'
import { mergeChannels, type SeedChannel } from '@core/src/shared/channels'
import { findSeriesSource } from '@core/src/shared/directory'
import {
  applyPartProgressData,
  createKhatmaData,
  deleteKhatmaData,
  KHATMA_CODE_PREFIX,
  normalizeKhatmaFile,
  parsePartCodePayload,
  setPageReadData,
  type KhatmaFile
} from '@core/src/shared/khatma'
import {
  hadithBooksSummary,
  indexHadithFile,
  searchHadithIndex,
  searchProseChapters,
  searchTafsirFile,
  TAFSIR_BOOKS,
  tafsirAyahFromFile,
  tafsirSuraFromFile,
  type IndexedHadithBook,
  type RawHadithFile,
  type RawTafsirFile
} from '@core/src/shared/library-core'
import type { ProseBookInfo, ProseChapter } from '@core/src/shared/types'
import {
  buildMushafMeta,
  buildMushafPage,
  buildSuraPages,
  searchMushaf,
  type QuranDataset
} from '@core/src/shared/mushaf'
import {
  addToPlaylistData,
  createPlaylistData,
  deletePlaylistData,
  moveInPlaylistData,
  normalizePlaylistFile,
  parseImportedPlaylistPayload,
  PLAYLIST_CODE_PREFIX,
  removeFromPlaylistData,
  renamePlaylistData,
  toggleFavoriteData,
  type PlaylistFile,
  type PlaylistItem
} from '@core/src/shared/playlists'
import { normalizeSettings } from '@core/src/shared/settings'
import { dateKey, streak, toggleWirdItem, wirdFor, type WirdItemKey, type WirdLog } from '@core/src/shared/wird'
import adhkarContent from '@core/src/shared/content/adhkar.json'
import qisasContent from '@core/src/shared/content/qisas.json'
import channelsContent from '@core/src/shared/content/channels.json'
import duasContent from '@core/src/shared/content/duas.json'
import quranRaw from '@core/src/shared/content/quran.json'
import recitersContent from '@core/src/shared/content/reciters.json'
import seriesContent from '@core/src/shared/content/series.json'
import wirdContent from '@core/src/shared/content/wird.json'
import pkg from '../package.json'
import { downloadDirect, isDownloaded, localPath } from './downloads'
import { decodeShareCode, encodeShareCode, readJson, writeJson } from './storage'
import { seriesThumbUrl, videoThumbUrl } from './thumbs'
import {
  buildUserChannel,
  fetchArchiveLessonsMobile,
  fetchChannelLessonsMobile,
  fetchPlaylistLessons,
  fetchRssLessonsMobile
} from './youtube'

export const APP_VERSION: string = pkg.version

const quranData = quranRaw as unknown as QuranDataset
const allReciters = recitersContent.reciters as RecitationEdition[]

const SETTINGS_KEY = 'sabil.settings'
const WIRD_LOG_KEY = 'sabil.wird-log'
const CHANNELS_KEY = 'sabil.channels'
const MUSHAF_KEY = 'sabil.mushaf'
const KHATMA_KEY = 'sabil.khatmas'
const PLAYLISTS_KEY = 'sabil.playlists.v2'
const POSITIONS_KEY = 'sabil.positions'
const VERSE_MARKS_KEY = 'sabil.verse-marks'
const REFLECTIONS_KEY = 'sabil.reflections'

const hadithCache = new Map<HadithBookId, IndexedHadithBook | null>()
const hadithLoading = new Map<HadithBookId, Promise<IndexedHadithBook | null>>()
const tafsirCache = new Map<TafsirBookId, RawTafsirFile | null>()
const tafsirLoading = new Map<TafsirBookId, Promise<RawTafsirFile | null>>()

async function fetchLibraryJson<T>(bookId: string): Promise<T | null> {
  try {
    const res = await fetch(`/library/${bookId}.json`)
    if (!res.ok) return null
    return (await res.json()) as T
  } catch {
    return null
  }
}

async function loadHadithBook(bookId: HadithBookId): Promise<IndexedHadithBook | null> {
  if (hadithCache.has(bookId)) return hadithCache.get(bookId) ?? null
  let pending = hadithLoading.get(bookId)
  if (!pending) {
    pending = fetchLibraryJson<RawHadithFile>(bookId).then((raw) => {
      const indexed = raw ? indexHadithFile(bookId, raw) : null
      hadithCache.set(bookId, indexed)
      hadithLoading.delete(bookId)
      return indexed
    })
    hadithLoading.set(bookId, pending)
  }
  return pending
}

async function loadTafsirBook(bookId: TafsirBookId): Promise<RawTafsirFile | null> {
  if (tafsirCache.has(bookId)) return tafsirCache.get(bookId) ?? null
  let pending = tafsirLoading.get(bookId)
  if (!pending) {
    pending = fetchLibraryJson<RawTafsirFile>(bookId).then((raw) => {
      tafsirCache.set(bookId, raw)
      tafsirLoading.delete(bookId)
      return raw
    })
    tafsirLoading.set(bookId, pending)
  }
  return pending
}

function loadReflections(): Reflection[] {
  const list = readJson<Reflection[]>(REFLECTIONS_KEY, [])
  return Array.isArray(list) ? list.filter((r) => r && typeof r.key === 'string') : []
}

function saveReflectionsList(list: Reflection[]): Reflection[] {
  const sorted = [...list].sort((a, b) => (b.updatedAt ?? 0) - (a.updatedAt ?? 0))
  writeJson(REFLECTIONS_KEY, sorted)
  return sorted
}

export function exportBackupJson(): string {
  let tasbih: unknown = undefined
  let adhkar: unknown = undefined
  let activity: unknown = undefined
  let lessonNotes: unknown[] | undefined = undefined
  let worship: unknown = undefined
  try {
    const tRaw = window.localStorage.getItem('sabil.tasbih.v1')
    if (tRaw) tasbih = JSON.parse(tRaw)
    const aRaw = window.localStorage.getItem('sabil.adhkar.log.v1')
    if (aRaw) adhkar = JSON.parse(aRaw)
    const actRaw = window.localStorage.getItem('sabil.activity.v1')
    if (actRaw) activity = JSON.parse(actRaw)
    const lnRaw = window.localStorage.getItem('sabil.lesson-notes.v1')
    if (lnRaw) lessonNotes = JSON.parse(lnRaw)
    const wRaw = window.localStorage.getItem('sabil.worship.v1')
    if (wRaw) worship = JSON.parse(wRaw)
  } catch {
    // ignore
  }
  const payload = buildBackupPayload({
    settings: loadSettings() as unknown as Record<string, unknown>,
    channels: readJson<Channel[]>(CHANNELS_KEY, []),
    khatmas: loadKhatmaFile(),
    playlists: loadPlaylistFile(),
    mushaf: loadMushafState(),
    wirdLog: loadWirdLog(),
    reflections: loadReflections(),
    positions: readJson<PlaybackPosition[]>(POSITIONS_KEY, []),
    tasbih,
    adhkar,
    activity,
    lessonNotes,
    worship
  })
  return JSON.stringify(payload, null, 2)
}

export function importBackupJson(rawText: string): { ok: true } | { ok: false; error: string } {
  const parsed = parseBackupJson(rawText)
  if (!parsed.ok) return parsed
  const d = parsed.backup.data
  if (d.settings && typeof d.settings === 'object') {
    saveSettings(d.settings as Partial<Settings>)
  }
  if (Array.isArray(d.channels)) writeJson(CHANNELS_KEY, d.channels)
  if (d.khatmas) saveKhatmaFile(normalizeKhatmaFile(d.khatmas))
  if (d.playlists) savePlaylistFile(normalizePlaylistFile(d.playlists))
  if (d.mushaf && typeof d.mushaf === 'object') writeJson(MUSHAF_KEY, d.mushaf)
  if (d.wirdLog && typeof d.wirdLog === 'object') writeJson(WIRD_LOG_KEY, d.wirdLog)
  if (Array.isArray(d.reflections)) saveReflectionsList(d.reflections as Reflection[])
  if (Array.isArray(d.positions)) writeJson(POSITIONS_KEY, d.positions)
  try {
    if (d.tasbih) window.localStorage.setItem('sabil.tasbih.v1', JSON.stringify(d.tasbih))
    if (d.adhkar) window.localStorage.setItem('sabil.adhkar.log.v1', JSON.stringify(d.adhkar))
    if (d.activity) window.localStorage.setItem('sabil.activity.v1', JSON.stringify(d.activity))
    if (Array.isArray(d.lessonNotes)) window.localStorage.setItem('sabil.lesson-notes.v1', JSON.stringify(d.lessonNotes))
    if (d.worship) window.localStorage.setItem('sabil.worship.v1', JSON.stringify(d.worship))
  } catch {
    // ignore
  }
  return { ok: true }
}

const NO_TOOLS = {
  ytdlp: { available: false, path: null, version: null, how: null, trust: 'missing' as const },
  ffmpeg: { available: false, path: null }
}

function installedVersion(): string {
  try {
    const told = window.SabilNative?.appVersion?.()
    return told && told.length > 0 ? told : APP_VERSION
  } catch {
    return APP_VERSION
  }
}

export function loadSettings(): Settings {
  return normalizeSettings(readJson<Partial<Settings>>(SETTINGS_KEY, {}), '')
}

export function applyThemeLive(theme: Settings['theme']): void {
  if (theme === 'system') {
    document.documentElement.removeAttribute('data-theme')
    const prefersDark = window.matchMedia?.('(prefers-color-scheme: dark)').matches
    window.SabilNative?.setTheme?.(prefersDark ? 'dark' : 'cream')
  } else {
    document.documentElement.setAttribute('data-theme', theme)
    window.SabilNative?.setTheme?.(theme)
  }
}

function saveSettings(patch: Partial<Settings>): Settings {
  const next = normalizeSettings({ ...loadSettings(), ...patch }, '')
  writeJson(SETTINGS_KEY, next)
  applyThemeLive(next.theme)
  return next
}

function loadChannels(): Channel[] {
  const mine = readJson<Channel[]>(CHANNELS_KEY, [])
  return mergeChannels(channelsContent.channels as SeedChannel[], mine)
}

function loadWirdLog(): WirdLog {
  const stored = readJson<WirdLog>(WIRD_LOG_KEY, { days: {} })
  return stored && typeof stored.days === 'object' && stored.days !== null ? stored : { days: {} }
}

function loadMushafState(): { lastPage?: number; bookmarks?: number[] } {
  return readJson<{ lastPage?: number; bookmarks?: number[] }>(MUSHAF_KEY, {})
}

function loadKhatmaFile(): KhatmaFile {
  return normalizeKhatmaFile(readJson<unknown>(KHATMA_KEY, null))
}

function saveKhatmaFile(next: KhatmaFile): KhatmaFile {
  writeJson(KHATMA_KEY, next)
  return next
}

export function loadPlaylistFile(): PlaylistFile {
  return normalizePlaylistFile(readJson<unknown>(PLAYLISTS_KEY, null))
}

function savePlaylistFile(next: PlaylistFile): PlaylistFile {
  writeJson(PLAYLISTS_KEY, next)
  return next
}

export function loadPositions(): PlaybackPosition[] {
  const stored = readJson<PlaybackPosition[]>(POSITIONS_KEY, [])
  const list = Array.isArray(stored) ? stored.filter((p) => p && p.videoId && p.seconds > 2) : []
  // Also merge native PlaybackService's saved position after kill if newer.
  try {
    const raw = window.SabilNative?.lastPlaybackState?.()
    if (raw) {
      const saved = JSON.parse(raw) as {
        positionMs?: number
        durationMs?: number
        title?: string
        subtitle?: string
        url?: string
        updatedAt?: number
      }
      if (
        saved.url &&
        !saved.url.includes('radiojar.com') &&
        !saved.url.includes('qurango.net/radio/') &&
        (saved.positionMs ?? 0) > 3000
      ) {
        const id = `audio:${saved.url}`
        const existing = list.find((p) => p.videoId === id)
        if (!existing || (saved.updatedAt ?? 0) > existing.at) {
          const entry: PlaybackPosition = {
            videoId: id,
            title: saved.title || 'تلاوة',
            channel: saved.subtitle || null,
            seconds: Math.floor((saved.positionMs ?? 0) / 1000),
            durationSeconds: saved.durationMs ? Math.floor(saved.durationMs / 1000) : null,
            at: saved.updatedAt ?? Date.now(),
            audioUrl: saved.url
          }
          const filtered = list.filter((p) => p.videoId !== id)
          filtered.unshift(entry)
          return filtered.sort((a, b) => b.at - a.at)
        }
      }
    }
  } catch {
    // ignore
  }
  return list.sort((a, b) => b.at - a.at)
}

export function savePlaybackPosition(pos: PlaybackPosition): void {
  const list = readJson<PlaybackPosition[]>(POSITIONS_KEY, []).filter((item) => item.videoId !== pos.videoId)
  list.unshift(pos)
  writeJson(POSITIONS_KEY, list.slice(0, 60))
}

export function clearPlaybackPosition(videoId: string): void {
  const list = readJson<PlaybackPosition[]>(POSITIONS_KEY, []).filter((item) => item.videoId !== videoId)
  writeJson(POSITIONS_KEY, list)
}

const noop = (): (() => void) => () => {}

const api = {
  initialTab: null,
  autoPlay: null,
  localTest: null,
  startPage: null,

  state: async (): Promise<AppState> => ({
    settings: loadSettings(),
    tools: NO_TOOLS,
    channels: loadChannels(),
    version: installedVersion(),
    platform: 'android'
  }),

  wird: async (): Promise<WirdDay> => wirdFor(wirdContent),
  duas: async (): Promise<DuaCategory[]> => duasContent.categories as DuaCategory[],
  adhkar: async (): Promise<AdhkarCategory[]> => adhkarContent.categories as AdhkarCategory[],

  // Offline Multi-Book Library & In-Mushaf Tafsir (bundled gzipped in APK assets/library/)
  libraryInfo: async (bookId: HadithBookId = 'bukhari'): Promise<LibraryInfo | null> => {
    const book = await loadHadithBook(bookId)
    return book?.info ?? null
  },
  libraryBooks: async (bookId: HadithBookId = 'bukhari'): Promise<LibraryBook[]> => {
    const book = await loadHadithBook(bookId)
    return book ? hadithBooksSummary(book) : []
  },
  librarySearch: async (query: string, bookId: HadithBookId = 'bukhari'): Promise<LibrarySearchResult> => {
    const book = await loadHadithBook(bookId)
    if (!book) return { total: 0, hits: [], missing: true }
    return searchHadithIndex(book, query, 40)
  },
  libraryHadith: async (n: number, bookId: HadithBookId = 'bukhari'): Promise<LibraryHadith | null> => {
    const book = await loadHadithBook(bookId)
    const found = book?.entries.find((e) => e.n === n)
    return found ? { n: found.n, book: found.book, text: found.text, chapterTitle: found.chapterTitle } : null
  },
  libraryBook: async (bookNum: number, bookId: HadithBookId = 'bukhari'): Promise<LibraryHadith[]> => {
    const book = await loadHadithBook(bookId)
    if (!book) return []
    return book.entries
      .filter((e) => e.book === bookNum)
      .map((e) => ({ n: e.n, book: e.book, text: e.text, chapterTitle: e.chapterTitle }))
  },
  tafsirAyah: async (bookId: TafsirBookId, sura: number, aya: number): Promise<TafsirAyahResult> => {
    const meta = TAFSIR_BOOKS.find((b) => b.id === bookId) ?? TAFSIR_BOOKS[0]
    const raw = await loadTafsirBook(bookId)
    if (!raw) return { bookId, title: meta.title, author: meta.author, text: null, missing: true }
    return { bookId, title: meta.title, author: meta.author, text: tafsirAyahFromFile(raw, sura, aya) }
  },
  tafsirSura: async (bookId: TafsirBookId, sura: number): Promise<{ ayahs: string[]; missing?: boolean }> => {
    const raw = await loadTafsirBook(bookId)
    if (!raw) return { ayahs: [], missing: true }
    return { ayahs: tafsirSuraFromFile(raw, sura) }
  },
  tafsirSearch: async (bookId: TafsirBookId, query: string): Promise<TafsirSearchResult> => {
    const raw = await loadTafsirBook(bookId)
    if (!raw) return { total: 0, hits: [], missing: true }
    return searchTafsirFile(raw, query, 35)
  },

  // Personal Ayah Reflections («تدبّراتي»)
  reflections: async (): Promise<Reflection[]> => loadReflections(),
  reflectionSave: async (entry: Reflection): Promise<Reflection[]> => {
    const next = loadReflections().filter((r) => r.key !== entry.key)
    next.unshift(entry)
    return saveReflectionsList(next)
  },
  reflectionDelete: async (key: string): Promise<Reflection[]> =>
    saveReflectionsList(loadReflections().filter((r) => r.key !== key)),

  series: async () => seriesContent,
  reciters: async () => ({ reciters: allReciters }),
  channels: async () => loadChannels(),

  addChannel: async (input: string): Promise<Channel[]> => {
    const created = buildUserChannel(input)
    const mine = readJson<Channel[]>(CHANNELS_KEY, [])
    writeJson(CHANNELS_KEY, [...mine.filter((c) => c.id !== created.id), created])
    return loadChannels()
  },

  removeChannel: async (id: string): Promise<Channel[]> => {
    const mine = readJson<Channel[]>(CHANNELS_KEY, []).filter((c) => c.id !== id)
    writeJson(CHANNELS_KEY, mine)
    return loadChannels()
  },

  lessons: async (channelId: string, force = false) => {
    const channel =
      loadChannels().find((c) => c.id === channelId) ??
      findSeriesSource(seriesContent.series as unknown as import('@core/src/shared/types').SeriesEntry[], channelId)
    if (!channel) return { channelId, lessons: [], fetchedAt: null, error: 'القناة دي مش موجودة.' }
    return fetchChannelLessonsMobile(channel, 40, force)
  },

  seriesLessons: async (playlistId: string, limit = 80, force = false) =>
    fetchPlaylistLessons(playlistId, limit, force),

  rssLessons: async (rssUrl: string, limit = 120, force = false) =>
    fetchRssLessonsMobile(rssUrl, limit, force),

  archiveLessons: async (archiveId: string, limit = 200, force = false) =>
    fetchArchiveLessonsMobile(archiveId, limit, force),

  newLessons: async () => [],
  newLessonsSeen: async () => ({ ok: true }),

  thumb: (videoId: string) => videoThumbUrl(videoId),
  seriesThumb: (playlistId: string) => seriesThumbUrl(playlistId),

  // Wird
  wirdLog: async () => {
    const data = loadWirdLog()
    return { days: data.days, streak: streak(data, dateKey()) }
  },
  wirdToggle: async (day: string, item: WirdItemKey, done: boolean) => {
    const data = toggleWirdItem(loadWirdLog(), day, item, done)
    writeJson(WIRD_LOG_KEY, data)
    return { days: data.days, streak: streak(data, dateKey()) }
  },

  // Mushaf (100% offline from single-source @core/src/shared/mushaf.ts + quran.json)
  mushafMeta: async () => buildMushafMeta(quranData),
  mushafPage: async (page: number) => buildMushafPage(quranData, page, loadMushafState()),
  mushafOpen: async (page: number) => {
    const cur = loadMushafState()
    writeJson(MUSHAF_KEY, { ...cur, lastPage: Math.max(1, Math.min(604, Math.round(page))) })
    return { ok: true }
  },
  mushafBookmark: async (page: number) => {
    const cur = loadMushafState()
    const set = new Set(cur.bookmarks ?? [])
    if (set.has(page)) set.delete(page)
    else set.add(page)
    const bookmarks = [...set].sort((a, b) => a - b)
    writeJson(MUSHAF_KEY, { ...cur, bookmarks })
    return { bookmarks }
  },
  mushafSearch: async (query: string) => ({ matches: searchMushaf(quranData, query) }),
  suraPages: async () => buildSuraPages(quranData),

  // Recitation from Mushaf (licensed mp3quran.net + local downloaded file support)
  recitePlan: async (editionId: string, sura: number, _ayahCount: number) => {
    const reciter = allReciters.find((r) => r.id === editionId)
    if (!reciter || !reciter.surahBase) throw new Error('قارئ غير متاح للتشغيل هنا.')
    const suraMeta = quranData.suras[sura - 1]
    const suraName = suraMeta?.name ?? `سورة ${sura}`
    const track = reciter.tracks?.find((t) => t.sura === sura)
    const fileName = track
      ? track.file
      : reciter.surahPattern === 'plain'
        ? String(sura)
        : String(sura).padStart(3, '0')
    const remote = `${reciter.surahBase}${fileName}.mp3`
    const mockTrack = { kind: 'audio' as const, title: suraName, subtitle: reciter.name, url: remote }
    const hasLocal = isDownloaded(mockTrack)
    const url = hasLocal ? (localPath(mockTrack) ?? remote) : remote
    return { kind: 'surah' as const, files: [url], local: hasLocal }
  },

  reciteDownload: async (editionId: string, sura: number, _ayahCount: number) => {
    const reciter = allReciters.find((r) => r.id === editionId)
    if (!reciter || !reciter.surahBase) throw new Error('التنزيل مش متاح للقارئ ده.')
    const suraMeta = quranData.suras[sura - 1]
    const suraName = suraMeta?.name ?? `سورة ${sura}`
    const track = reciter.tracks?.find((t) => t.sura === sura)
    const fileName = track
      ? track.file
      : reciter.surahPattern === 'plain'
        ? String(sura)
        : String(sura).padStart(3, '0')
    const remote = `${reciter.surahBase}${fileName}.mp3`
    downloadDirect(remote, `${suraName} - ${reciter.name}.mp3`, suraName, reciter.name)
    return { kind: 'surah' as const, files: 1 }
  },

  // Khatma (single-source @core/src/shared/khatma.ts)
  khatmas: async () => loadKhatmaFile().khatmas,
  khatmaCreate: async (name: string, parts: number, names: string[]) =>
    saveKhatmaFile(createKhatmaData(loadKhatmaFile(), name, parts, names ?? [])),
  khatmaDelete: async (id: string) => saveKhatmaFile(deleteKhatmaData(loadKhatmaFile(), id)),
  khatmaPage: async (khatmaId: string, partId: string, page: number, isRead: boolean) =>
    saveKhatmaFile(setPageReadData(loadKhatmaFile(), khatmaId, partId, page, isRead)),
  khatmaCode: async (khatmaId: string, partId: string) => {
    const k = loadKhatmaFile().khatmas.find((entry) => entry.id === khatmaId)
    const p = k?.parts.find((entry) => entry.id === partId)
    if (!k || !p) return null
    return encodeShareCode(KHATMA_CODE_PREFIX, {
      v: 1,
      k: k.name,
      n: p.name,
      f: p.fromPage,
      t: p.toPage,
      r: p.read
    })
  },
  khatmaApply: async (khatmaId: string, code: string) => {
    const raw = decodeShareCode(KHATMA_CODE_PREFIX, code) as {
      k?: string
      n?: string
      f?: number
      t?: number
      r?: number[]
    } | null
    const parsed = raw ? parsePartCodePayload(raw) : null
    if (!parsed) {
      return { error: 'الكود مش مفهوم. اتأكد إنه اتنسخ كامل.', khatmas: loadKhatmaFile().khatmas }
    }
    const next = saveKhatmaFile(applyPartProgressData(loadKhatmaFile(), khatmaId, parsed))
    return { error: null, khatmas: next.khatmas }
  },

  // Playlists + Favorites (single-source @core/src/shared/playlists.ts)
  playlists: async () => loadPlaylistFile().playlists,
  favorites: async () => loadPlaylistFile().favorites,
  favoriteToggle: async (item: PlaylistItem) => {
    const res = toggleFavoriteData(loadPlaylistFile(), item)
    savePlaylistFile(res.data)
    return { favorites: res.data.favorites, favored: res.favored }
  },
  playlistCreate: async (name: string) => savePlaylistFile(createPlaylistData(loadPlaylistFile(), name)),
  playlistRename: async (id: string, name: string) => savePlaylistFile(renamePlaylistData(loadPlaylistFile(), id, name)),
  playlistDelete: async (id: string) => savePlaylistFile(deletePlaylistData(loadPlaylistFile(), id)),
  playlistAdd: async (id: string, item: PlaylistItem) =>
    savePlaylistFile(addToPlaylistData(loadPlaylistFile(), id, item)),
  playlistRemove: async (id: string, videoId: string) =>
    savePlaylistFile(removeFromPlaylistData(loadPlaylistFile(), id, videoId)),
  playlistMove: async (id: string, videoId: string, direction: -1 | 1) =>
    savePlaylistFile(moveInPlaylistData(loadPlaylistFile(), id, videoId, direction)),
  playlistCode: async (id: string) => {
    const list = loadPlaylistFile().playlists.find((entry) => entry.id === id)
    if (!list) return null
    return encodeShareCode(PLAYLIST_CODE_PREFIX, {
      v: 1,
      n: list.name,
      items: list.items.map((item) => ({
        v: item.videoId,
        t: item.title,
        c: item.channel,
        d: item.durationSeconds,
        a: item.audioUrl ?? undefined,
        p: item.playlistId ?? undefined
      }))
    })
  },
  playlistImport: async (code: string) => {
    const raw = decodeShareCode(PLAYLIST_CODE_PREFIX, code) as {
      n?: string
      items?: Array<Record<string, unknown>>
    } | null
    if (!raw || typeof raw !== 'object') {
      return {
        imported: 0,
        skipped: 0,
        error: 'الكود مش مفهوم. اتأكد إنه اتنسخ كامل.',
        playlists: loadPlaylistFile().playlists
      }
    }
    const parsed = parseImportedPlaylistPayload(raw)
    if (parsed.items.length === 0) {
      return {
        imported: 0,
        skipped: parsed.skipped,
        error: 'الكود ده مفيهوش دروس صالحة.',
        playlists: loadPlaylistFile().playlists
      }
    }
    const createdFile = createPlaylistData(loadPlaylistFile(), parsed.name)
    const createdId = createdFile.playlists[0]?.id
    let next = createdFile
    if (createdId) {
      for (const item of parsed.items) {
        next = addToPlaylistData(next, createdId, item)
      }
    }
    savePlaylistFile(next)
    return { imported: parsed.items.length, skipped: parsed.skipped, error: null, playlists: next.playlists }
  },

  // Playback positions
  positions: async () => loadPositions(),
  savePosition: async (position: PlaybackPosition) => {
    savePlaybackPosition(position)
    return { ok: true }
  },
  clearPosition: async (videoId: string) => {
    clearPlaybackPosition(videoId)
    return { ok: true }
  },

  // Settings
  updateSettings: async (patch: Partial<Settings>): Promise<Settings> => saveSettings(patch),

  // Native Gallery Save & System Share Sheet for Calligraphy Cards
  saveImage: async (dataUrl: string, suggestedName: string) => {
    const raw = window.SabilNative?.saveImage?.(dataUrl, suggestedName)
    if (!raw) return { ok: false, error: 'الحفظ في المعرض متاح على جهاز أندرويد.' }
    try {
      return JSON.parse(raw) as { ok: boolean; path?: string; error?: string }
    } catch {
      return { ok: false, error: 'مقدرتش أحفظ البطاقة.' }
    }
  },
  shareImage: async (dataUrl: string, suggestedName: string) => {
    const raw = window.SabilNative?.shareImage?.(dataUrl, suggestedName)
    if (!raw) return { ok: false, error: 'مشاركة البطاقة متاحة على جهاز أندرويد.' }
    try {
      return JSON.parse(raw) as { ok: boolean; error?: string }
    } catch {
      return { ok: false, error: 'مقدرتش أفتح نافذة المشاركة.' }
    }
  },

  // Non-desktop stubs (clean Arabic messages, no silent throw)
  jobs: async () => [],
  lessonsIndex: async () => [],
  onJobs: noop,
  onTools: noop,
  onUpdate: noop,
  onToolProgress: noop,
  updateState: async () => ({ status: 'idle' as const, version: null, percent: null, portable: false }),

  /* ---- the shared screens that arrived with the 0.41.0 core ---- */

  /** Verse marks, kept in the phone's own storage next to the page bookmarks. */
  mushafVerseMarks: async (): Promise<{ marks: VerseMark[] }> => ({
    marks: readJson<VerseMark[]>(VERSE_MARKS_KEY, [])
  }),

  mushafVerseMark: async (sura: number, aya: number, page: number): Promise<{ marks: VerseMark[] }> => {
    const marks = readJson<VerseMark[]>(VERSE_MARKS_KEY, [])
    const without = marks.filter((mark) => !(mark.sura === sura && mark.aya === aya))
    const next: VerseMark[] = without.length === marks.length ? [...marks, { sura, aya, page }] : without
    writeJson(VERSE_MARKS_KEY, next)
    return { marks: next }
  },

  /** Prose search over the library is not bundled on the phone yet. */
  /* ---- قصص الأنبياء: the prose book from the shared content folder ---- */

  proseInfo: async (): Promise<ProseBookInfo> => {
    const { chapters: _chapters, ...info } = qisasContent as unknown as ProseBookInfo & {
      chapters: ProseChapter[]
    }
    return info as ProseBookInfo
  },

  proseChapters: async (): Promise<Array<{ index: number; volume: string; title: string }>> =>
    (qisasContent as unknown as { chapters: ProseChapter[] }).chapters.map((chapter) => ({
      index: chapter.index,
      volume: chapter.volume,
      title: chapter.title
    })),

  proseChapter: async (index: number): Promise<ProseChapter | null> =>
    (qisasContent as unknown as { chapters: ProseChapter[] }).chapters.find(
      (chapter) => chapter.index === index
    ) ?? null,

  proseSearch: async (
    query: string
  ): Promise<{ total: number; hits: Array<{ index: number; title: string; snippet: string }> }> =>
    searchProseChapters((qisasContent as unknown as { chapters: ProseChapter[] }).chapters, query),


  /** Per-link live radio status comes from the desktop engine; the phone has none. */
  radioStatus: async (): Promise<{ status: Record<string, boolean> }> => ({ status: {} })
}

type VerseMark = { sura: number; aya: number; page: number }

export interface UpdateStatus {
  status: 'available' | 'latest' | 'error'
  version?: string
  notes?: string
  message?: string
}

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

export const canCheckUpdate = (): boolean => typeof window.SabilNative?.checkUpdate === 'function'
export function checkForUpdate(): void {
  window.SabilNative?.checkUpdate?.()
}

export function installSabilApi(): void {
  window.sabil = api
  const params = new URLSearchParams(window.location.search)
  const forcedTheme = params.get('theme')
  if (
    forcedTheme === 'dark' ||
    forcedTheme === 'cream' ||
    forcedTheme === 'emerald' ||
    forcedTheme === 'andalus' ||
    forcedTheme === 'oled' ||
    forcedTheme === 'sepia'
  ) {
    applyThemeLive(forcedTheme)
  } else {
    applyThemeLive(loadSettings().theme)
  }
}
