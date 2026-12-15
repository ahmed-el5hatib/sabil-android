/**
 * Settings: their shape, their defaults, and how a stored value is cleaned up.
 *
 * Shared so the desktop app and the mobile app never disagree about what an
 * unset setting means. Where the settings are kept is the caller's business.
 */
import type { Settings } from './types.js'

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
