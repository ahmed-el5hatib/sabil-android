/**
 * Device-local persistence backed by Android SharedPreferences (via SabilNative)
 * with localStorage fallback for desktop browser preview.
 *
 * Zero external handoff: there is intentionally no openExternal() here.
 */
const native = (): SabilNativeBridge | null => window.SabilNative ?? null

export function readRaw(key: string): string | null {
  try {
    const bridge = native()
    if (bridge) return bridge.get(key)
    return window.localStorage.getItem(key)
  } catch {
    return null
  }
}

export function writeRaw(key: string, value: string): void {
  try {
    const bridge = native()
    if (bridge) {
      bridge.set(key, value)
      return
    }
    window.localStorage.setItem(key, value)
  } catch {
    // storage quota or restricted context
  }
}

export function readJson<T>(key: string, fallback: T): T {
  const raw = readRaw(key)
  if (!raw) return fallback
  try {
    return JSON.parse(raw) as T
  } catch {
    return fallback
  }
}

export function writeJson(key: string, value: unknown): void {
  writeRaw(key, JSON.stringify(value))
}

export async function copyToClipboard(text: string): Promise<boolean> {
  try {
    if (native()?.copyText?.(text)) return true
  } catch {
    // fall through
  }
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text)
      return true
    }
  } catch {
    // fall through
  }
  return false
}

function toBase64Url(text: string): string {
  const bytes = new TextEncoder().encode(text)
  let bin = ''
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i])
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '')
}

function fromBase64Url(b64: string): string {
  const padded = b64.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (b64.length % 4)) % 4)
  const bin = atob(padded)
  const bytes = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
  return new TextDecoder().decode(bytes)
}

/** Interoperable share code encoding (raw deflate on Android, JSON fallback in browser preview). */
export function encodeShareCode(prefix: string, payload: unknown): string {
  const json = JSON.stringify(payload)
  const compressed = native()?.deflateBase64?.(json)
  if (compressed && compressed.length > 0) return `${prefix}${compressed}`
  return `${prefix}raw:${toBase64Url(json)}`
}

export function decodeShareCode(prefix: string, raw: string): unknown | null {
  const trimmed = raw.trim()
  if (!trimmed.startsWith(prefix)) return null
  const body = trimmed.slice(prefix.length).trim()
  if (!body) return null
  try {
    if (body.startsWith('raw:')) {
      return JSON.parse(fromBase64Url(body.slice(4)))
    }
    const inflated = native()?.inflateBase64?.(body)
    if (inflated && inflated.length > 0) {
      return JSON.parse(inflated)
    }
    return JSON.parse(fromBase64Url(body))
  } catch {
    return null
  }
}
