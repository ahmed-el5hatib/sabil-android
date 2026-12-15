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
function openPlaylistInside(url: string): boolean {
  const match = url.match(/[?&]list=([\w-]+)/)
  if (!match || !/youtube\.com\/playlist/.test(url)) return false
  window.dispatchEvent(new CustomEvent('sabil:playlist', { detail: { playlistId: match[1] } }))
  return true
}

/** A link leaves the app: the phone's browser, or the YouTube app for a video. */
export function openExternal(url: string): void {
  if (openPlaylistInside(url)) return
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
