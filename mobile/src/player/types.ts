export interface Track {
  kind: 'audio' | 'video'
  id?: string
  title: string
  subtitle: string
  /** Audio stream or local file:// URL for kind 'audio'. */
  url?: string
  /** YouTube playlist id for kind 'video'. */
  playlistId?: string
  /** YouTube video id for kind 'video'. */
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
