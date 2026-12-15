/** One thing the player can play: a recitation file, or a YouTube playlist. */
export interface Track {
  kind: 'audio' | 'video'
  title: string
  subtitle: string
  /** The audio file itself, for kind 'audio'. */
  url?: string
  /** The YouTube playlist, for kind 'video'. */
  playlistId?: string
  /** One YouTube video, for kind 'video': a single lesson rather than a series. */
  videoId?: string
}
