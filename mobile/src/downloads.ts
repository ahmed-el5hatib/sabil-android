/**
 * Offline downloads bridge for Android (HTTP Range resumable, licensed sources first).
 */
import type { Track } from './player/types'

export interface DownloadJobEntry {
  name: string
  title: string
  subtitle: string
  url: string
  path: string
  status: 'queued' | 'running' | 'done' | 'stopped' | 'failed'
  done: number
  total: number
  speed: number
  error: string
  createdAt: number
}

export interface StoredFile {
  name: string
  title?: string
  subtitle?: string
  size: number
  path: string
}

export interface DownloadsState {
  jobs: DownloadJobEntry[]
  files: StoredFile[]
  progress: Record<string, { done: number; total: number; speed?: number }>
}

const native = (): SabilNativeBridge | null => window.SabilNative ?? null

/** Stable unique filename combining reciter/subtitle and sura/title so suras from different reciters never collide. */
export function fileNameFor(track: Track): string {
  const base = track.subtitle ? `${track.title} - ${track.subtitle.split('·')[0].trim()}` : track.title
  return `${base}.mp3`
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
    const p = native()?.downloadPath?.(fileNameFor(track))
    return p ? `file://${p}` : null
  } catch {
    return null
  }
}

export function downloadTrack(track: Track): void {
  if (track.kind !== 'audio' || !track.url) return
  const name = fileNameFor(track)
  try {
    if (native()?.downloadStartMeta) {
      native()?.downloadStartMeta?.(track.url, name, track.title, track.subtitle)
    } else {
      native()?.downloadStart?.(track.url, name)
    }
  } catch {
    // surfaced via downloadList status
  }
}

export function downloadDirect(url: string, name: string, title: string, subtitle: string): void {
  try {
    if (native()?.downloadStartMeta) {
      native()?.downloadStartMeta?.(url, name, title, subtitle)
    } else {
      native()?.downloadStart?.(url, name)
    }
  } catch {
    // ignore
  }
}

export function cancelDownload(name: string): void {
  try {
    native()?.downloadCancel?.(name)
  } catch {
    // ignore
  }
}

export function retryDownload(name: string): void {
  try {
    native()?.downloadRetry?.(name)
  } catch {
    // ignore
  }
}

export function removeDownload(name: string): void {
  try {
    native()?.downloadRemove?.(name)
  } catch {
    // ignore
  }
}

export function downloadsTotalBytes(): number {
  try {
    return Number(native()?.downloadTotalBytes?.() ?? 0)
  } catch {
    return 0
  }
}

export function downloadsState(): DownloadsState {
  try {
    const raw = native()?.downloadList?.()
    if (!raw) return { jobs: [], files: [], progress: {} }
    const parsed = JSON.parse(raw) as Partial<DownloadsState>
    return {
      jobs: Array.isArray(parsed.jobs) ? parsed.jobs : [],
      files: Array.isArray(parsed.files) ? parsed.files : [],
      progress: parsed.progress ?? {}
    }
  } catch {
    return { jobs: [], files: [], progress: {} }
  }
}
