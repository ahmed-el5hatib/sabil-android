import type { SubtitleTrack } from '../../shared/video-plan.js'

export interface FormatOption {
  /** yt-dlp format selector, e.g. "bestvideo[height<=1080]+bestaudio/best" */
  selector: string
  label: string
  detail: string
  kind: 'video' | 'audio'
  needsFfmpeg: boolean
  approxBytes: number | null
}

export interface ProgressUpdate {
  downloaded: number
  total: number | null
  speed: number
  etaSeconds: number | null
  connections: number
}

export interface VideoInfo {
  id: string
  title: string
  uploader: string | null
  durationSeconds: number | null
  thumbnail: string | null
  extractor: string
  formats: FormatOption[]
  /** Real tracks first, then automatic captions. */
  subtitles: SubtitleTrack[]
  /** Set when the link itself is a playlist or a channel. */
  playlist: unknown
}
