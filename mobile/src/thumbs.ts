/**
 * Disk-cached thumbnails for Android.
 *
 * Inside the Android WebView shell, MainActivity.shouldInterceptRequest serves
 * https://appassets.androidplatform.net/thumbs/v/<videoId>.jpg and
 * https://appassets.androidplatform.net/thumbs/p/<playlistId>.jpg directly out
 * of getCacheDir()/thumbs/, fetching over HTTPS only on the very first miss and
 * serving offline forever afterwards.
 */
const ASSET_ORIGIN = 'https://appassets.androidplatform.net'

function isNativeApp(): boolean {
  return typeof window.SabilNative !== 'undefined' && window.location.origin === ASSET_ORIGIN
}

function cleanId(id: string): string {
  return String(id ?? '').replace(/[^A-Za-z0-9_-]/g, '')
}

export async function videoThumbUrl(videoId: string): Promise<string | null> {
  const id = cleanId(videoId)
  if (id.length < 6) return null
  if (isNativeApp()) return `${ASSET_ORIGIN}/thumbs/v/${id}.jpg`
  return `https://i.ytimg.com/vi/${id}/hqdefault.jpg`
}

export async function seriesThumbUrl(playlistId: string): Promise<string | null> {
  const id = cleanId(playlistId)
  if (id.length < 10) return null
  if (isNativeApp()) return `${ASSET_ORIGIN}/thumbs/p/${id}.jpg`
  return null
}

export function thumbCacheBytes(): number {
  try {
    return Number(window.SabilNative?.thumbCacheBytes?.() ?? 0)
  } catch {
    return 0
  }
}

export function clearThumbCache(): void {
  try {
    window.SabilNative?.clearThumbCache?.()
  } catch {
    // ignore
  }
}
