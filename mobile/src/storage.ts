/**
 * Where the phone keeps what it remembers: the wird ticks and the settings.
 *
 * On the phone this is SharedPreferences, through the bridge the Android shell
 * installs. In a browser (a capture run, or `npm run dev`) it falls back to
 * localStorage, so the same build can be looked at without a device.
 */
const bridge = (): SabilNativeBridge | null => window.SabilNative ?? null

function rawGet(key: string): string | null {
  const native = bridge()
  if (native) {
    try {
      return native.get(key)
    } catch {
      return null
    }
  }
  try {
    return window.localStorage.getItem(key)
  } catch {
    return null
  }
}

function rawSet(key: string, value: string): void {
  const native = bridge()
  if (native) {
    try {
      native.set(key, value)
      return
    } catch {
      /* fall through to localStorage so a bridge failure never loses a tick */
    }
  }
  try {
    window.localStorage.setItem(key, value)
  } catch {
    /* storage is a convenience; a failed write must not break the screen */
  }
}

export function readJson<T>(key: string, fallback: T): T {
  const raw = rawGet(key)
  if (!raw) return fallback
  try {
    return JSON.parse(raw) as T
  } catch {
    return fallback
  }
}

export function writeJson(key: string, value: unknown): void {
  rawSet(key, JSON.stringify(value))
}

/**
 * A YouTube playlist stays inside the app: the player takes it, with YouTube's
 * own chrome hidden. Everything else still leaves for the browser.
 */
/**
 * The row he tapped, remembered from the last click, so the player can carry the
 * lesson's own title instead of a generic one. A link knows its URL; the text is
 * the only place the name lives.
 */
let lastClickedText = ''
export function watchClicks(): void {
  document.addEventListener(
    'click',
    (event) => {
      const target = event.target as HTMLElement | null
      const row = target?.closest('a,button,[role="button"]')
      const text = row?.textContent?.replace(/\s+/g, ' ').trim() ?? ''
      lastClickedText = text.slice(0, 90)
    },
    true
  )
}

function youtubeVideoId(url: string): string | null {
  const patterns = [
    /youtu\.be\/([\w-]{11})/,
    /[?&]v=([\w-]{11})/,
    /youtube\.com\/shorts\/([\w-]{11})/,
    /youtube(?:-nocookie)?\.com\/embed\/([\w-]{11})/
  ]
  for (const pattern of patterns) {
    const found = url.match(pattern)
    if (found) return found[1]
  }
  return null
}

/**
 * A single lesson is a YouTube video, and on the phone it must play in our own
 * player. Handing the link to an external intent is what made tapping a lesson
 * do nothing at all: there is no browser to fall back to.
 */
function openVideoInside(url: string): boolean {
  if (!/youtu\.?be/.test(url)) return false
  const videoId = youtubeVideoId(url)
  const list = url.match(/[?&]list=([\w-]+)/)
  if (!videoId && !list) return false
  window.dispatchEvent(
    new CustomEvent('sabil:video', {
      detail: { videoId, playlistId: list ? list[1] : null, title: lastClickedText }
    })
  )
  return true
}

function openPlaylistInside(url: string): boolean {
  const match = url.match(/[?&]list=([\w-]+)/)
  if (!match || !/youtube\.com\/playlist/.test(url)) return false
  window.dispatchEvent(new CustomEvent('sabil:playlist', { detail: { playlistId: match[1] } }))
  return true
}

/** A link leaves the app: the phone's browser, or the YouTube app for a video. */
export function openExternal(url: string): void {
  if (openPlaylistInside(url)) return
  if (openVideoInside(url)) return
  const native = bridge()
  if (native) {
    try {
      native.open(url)
      return
    } catch {
      /* fall through */
    }
  }
  window.open(url, '_blank', 'noopener')
}

/* ---- what he keeps: his playlists, his favourites, where he stopped ---- */

export interface SavedTrack {
  kind: 'audio' | 'video'
  title: string
  subtitle: string
  url?: string
  playlistId?: string
  videoId?: string
}

export interface Playlist {
  id: string
  name: string
  tracks: SavedTrack[]
  at: number
}

const PLAYLISTS_KEY = 'sabil.playlists'
const FAVORITES_KEY = 'sabil.favorites'
const RECENT_KEY = 'sabil.recent'
const RECENT_MAX = 20

const same = (a: SavedTrack, b: SavedTrack): boolean =>
  (a.url ?? '') === (b.url ?? '') && (a.videoId ?? '') === (b.videoId ?? '') && a.title === b.title

export function playlists(): Playlist[] {
  return readJson<Playlist[]>(PLAYLISTS_KEY, [])
}

export function savePlaylists(list: Playlist[]): void {
  writeJson(PLAYLISTS_KEY, list)
}

export function createPlaylist(name: string): Playlist {
  const list = playlists()
  const created: Playlist = { id: `pl-${Date.now()}`, name: name.trim() || 'قائمة', tracks: [], at: Date.now() }
  savePlaylists([created, ...list])
  return created
}

export function deletePlaylist(id: string): void {
  savePlaylists(playlists().filter((entry) => entry.id !== id))
}

export function addToPlaylist(id: string, track: SavedTrack): void {
  savePlaylists(
    playlists().map((entry) =>
      entry.id === id && !entry.tracks.some((known) => same(known, track))
        ? { ...entry, tracks: [...entry.tracks, track], at: Date.now() }
        : entry
    )
  )
}

export function removeFromPlaylist(id: string, track: SavedTrack): void {
  savePlaylists(
    playlists().map((entry) =>
      entry.id === id ? { ...entry, tracks: entry.tracks.filter((known) => !same(known, track)) } : entry
    )
  )
}

export function favorites(): SavedTrack[] {
  return readJson<SavedTrack[]>(FAVORITES_KEY, [])
}

export function isFavorite(track: SavedTrack): boolean {
  return favorites().some((known) => same(known, track))
}

/** Returns the state after the tap, so the button can say what it did. */
export function toggleFavorite(track: SavedTrack): boolean {
  const list = favorites()
  const kept = list.filter((known) => !same(known, track))
  const added = kept.length === list.length
  writeJson(FAVORITES_KEY, added ? [track, ...kept] : kept)
  return added
}

export interface RecentEntry {
  track: SavedTrack
  at: number
}

export function recent(): RecentEntry[] {
  return readJson<RecentEntry[]>(RECENT_KEY, [])
}

/** Where he stopped: the last thing he played, so «كمّل اللي بدأته» means it. */
export function remember(track: SavedTrack): void {
  const list = recent().filter((entry) => !same(entry.track, track))
  writeJson(RECENT_KEY, [{ track, at: Date.now() }, ...list].slice(0, RECENT_MAX))
}
