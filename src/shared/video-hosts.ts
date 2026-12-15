/**
 * Hosts that must never be handed to the plain HTTP downloader: the URL points
 * at a page, not at a file, so fetching it only produces HTML.
 */
export const VIDEO_HOSTS = [
  'youtube.com',
  'youtu.be',
  'youtube-nocookie.com',
  'vimeo.com',
  'dailymotion.com',
  'tiktok.com',
  'instagram.com',
  'facebook.com',
  'twitter.com',
  'x.com',
  'soundcloud.com',
  'twitch.tv'
]

export function isVideoUrl(raw: string): boolean {
  let host: string
  try {
    host = new URL(raw.trim()).hostname.toLowerCase().replace(/^www\./, '')
  } catch {
    return false
  }
  return VIDEO_HOSTS.some((known) => host === known || host.endsWith(`.${known}`))
}
