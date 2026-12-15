/**
 * Files kept on the phone.
 *
 * Only the recitations, which the CDN publishes as plain mp3 for offline use.
 * A YouTube lesson is never stored: its terms do not allow it, so it streams.
 */
import type { Track } from './player/types'

export interface StoredFile {
  name: string
  size: number
  path: string
}

export interface DownloadsState {
  files: StoredFile[]
  progress: Record<string, { done: number; total: number }>
}

const native = (): SabilNativeBridge | null => window.SabilNative ?? null

/** The name a track is stored under: its title, so the list reads like the app. */
export function fileNameFor(track: Track): string {
  return `${track.title}.mp3`
}

export function isDownloaded(track: Track): boolean {
  if (track.kind !== 'audio') return false
  try {
    return native()?.downloadHas?.(fileNameFor(track)) ?? false
  } catch {
    return false
  }
}

export function localPath(track: Track): string | null {
  try {
    const path = native()?.downloadPath?.(fileNameFor(track))
    return path ? `file://${path}` : null
  } catch {
    return null
  }
}

export function download(track: Track): void {
  if (track.kind !== 'audio' || !track.url) return
  try {
    native()?.downloadStart?.(track.url, fileNameFor(track))
  } catch {
    /* a failed download is a download that did not start; the list will say so */
  }
}

export function state(): DownloadsState {
  try {
    const raw = native()?.downloadList?.()
    if (!raw) return { files: [], progress: {} }
    return JSON.parse(raw) as DownloadsState
  } catch {
    return { files: [], progress: {} }
  }
}

export function remove(name: string): void {
  try {
    native()?.downloadRemove?.(name)
  } catch {
    /* nothing to do if it is already gone */
  }
}
