import * as fs from 'node:fs'
import * as path from 'node:path'
import type { Settings } from '../../shared/types.js'

export function readJson<T>(file: string, fallback: T): T {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8')) as T
  } catch {
    return fallback
  }
}

export function writeJson(file: string, value: unknown): void {
  try {
    fs.mkdirSync(path.dirname(file), { recursive: true })
    const tmp = `${file}.part`
    fs.writeFileSync(tmp, `${JSON.stringify(value, null, 2)}\n`, 'utf8')
    fs.renameSync(tmp, file)
  } catch {
    /* settings and caches are a convenience; a failed write must not break the app */
  }
}

export function defaultSettings(downloadDir: string): Settings {
  return {
    downloadDir,
    quality: 'best',
    theme: 'cream',
    audioOnly: true,
    showShorts: false,
    maxConcurrent: 1,
    interests: [],
    preferredChannels: [],
    favouriteReciters: [],
    ytdlpPath: null,
    ffmpegPath: null,
    cookiesFromBrowser: null
  }
}

const QUALITIES = new Set(['best', '1080', '720', '480'])

export function normalizeSettings(input: Partial<Settings> | null, downloadDir: string): Settings {
  const base = defaultSettings(downloadDir)
  if (!input || typeof input !== 'object') return base
  const quality = QUALITIES.has(String(input.quality)) ? (input.quality as Settings['quality']) : base.quality
  return {
    downloadDir: typeof input.downloadDir === 'string' && input.downloadDir.trim() ? input.downloadDir : base.downloadDir,
    quality,
    theme: input.theme === 'dark' || input.theme === 'system' ? input.theme : 'cream',
    audioOnly: input.audioOnly !== false,
    showShorts: input.showShorts === true,
    maxConcurrent: Math.min(3, Math.max(1, Math.round(Number(input.maxConcurrent) || 1))),
    interests: Array.isArray(input.interests)
      ? input.interests.filter((entry): entry is string => typeof entry === 'string').slice(0, 20)
      : base.interests,
    preferredChannels: Array.isArray(input.preferredChannels)
      ? input.preferredChannels.filter((entry): entry is string => typeof entry === 'string').slice(0, 60)
      : base.preferredChannels,
    favouriteReciters: Array.isArray(input.favouriteReciters)
      ? input.favouriteReciters.filter((entry): entry is string => typeof entry === 'string').slice(0, 200)
      : base.favouriteReciters,
    ytdlpPath: typeof input.ytdlpPath === 'string' && input.ytdlpPath.trim() ? input.ytdlpPath : null,
    ffmpegPath: typeof input.ffmpegPath === 'string' && input.ffmpegPath.trim() ? input.ffmpegPath : null,
    cookiesFromBrowser:
      typeof input.cookiesFromBrowser === 'string' && input.cookiesFromBrowser.trim() ? input.cookiesFromBrowser : null
  }
}
