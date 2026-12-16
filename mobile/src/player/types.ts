export interface Track {
  kind: 'audio' | 'video'
  id?: string
  title: string
  subtitle: string
  /** Audio stream or local file:// URL for kind 'audio' (or direct RSS episode). */
  url?: string
  /** Optional HTTP User-Agent header required by resolved CDN audio streams. */
  ua?: string
  /** YouTube playlist id for kind 'video'. */
  playlistId?: string
  /** YouTube video id for kind 'video' (also supports audio-only background mode!). */
  videoId?: string
  durationSeconds?: number | null
  /** Resume position in seconds when launched from «كمّل اللي بدأته». */
  startSeconds?: number
}

export function trackKey(track: Track): string {
  if (track.id) return track.id
  if (track.videoId) return track.videoId
  if (track.playlistId) return `pl:${track.playlistId}`
  if (track.url) return `audio:${track.url}`
  return `t:${track.title}`
}
