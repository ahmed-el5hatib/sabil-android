/**
 * Where the helper binaries come from, and what makes them trustworthy.
 *
 * One pinned version, written down once. The release workflow in
 * `.github/workflows/release.yml` carries the same numbers, and a test fails
 * when the two drift apart, so the copy inside the app and the copy the
 * installer downloads at runtime are the same build checked the same way.
 *
 * Nothing here fetches anything: the checksum parsing and the URL rules are
 * pure so they can be tested without a network.
 */

export interface DownloadPolicy {
  /** Refuse anything but https, at the first URL and at every redirect. */
  httpsOnly: boolean
  /** Hosts a download may come from. A leading dot matches any subdomain. */
  allowedHosts: string[]
}

/** The yt-dlp release the app is built and installed with. */
export const YTDLP_VERSION = '2026.12.06'
export const YTDLP_RELEASE_BASE = `https://github.com/yt-dlp/yt-dlp/releases/download/${YTDLP_VERSION}`
export const YTDLP_CHECKSUMS_URL = `${YTDLP_RELEASE_BASE}/SHA2-256SUMS`

/** The ffmpeg builds the app is built and installed with, in the order tried. */
export const FFMPEG_BTBN_BUILD = 'autobuild-2026-12-11-12-45'
export const FFMPEG_BTBN_BASE = `https://github.com/BtbN/FFmpeg-Builds/releases/download/${FFMPEG_BTBN_BUILD}`
export const FFMPEG_BTBN_CHECKSUMS_URL = `${FFMPEG_BTBN_BASE}/checksums.sha256`
export const FFMPEG_BTBN_ASSET = 'win64-gpl.zip'

export const FFMPEG_GYAN_PACKAGE = 'ffmpeg-9.1-essentials_build.zip'
export const FFMPEG_GYAN_URL = `https://www.gyan.dev/ffmpeg/builds/packages/${FFMPEG_GYAN_PACKAGE}`
export const FFMPEG_GYAN_SHA_URL = `${FFMPEG_GYAN_URL}.sha256`

/**
 * The hosts every helper download may come from. A release asset leaves
 * github.com and lands on one of GitHub's storage hosts; the whisper weights
 * leave huggingface.co for its CDN.
 */
export const TOOL_DOWNLOAD_POLICY: DownloadPolicy = {
  httpsOnly: true,
  allowedHosts: [
    'github.com',
    'objects.githubusercontent.com',
    'release-assets.githubusercontent.com',
    'gyan.dev',
    '.gyan.dev',
    'huggingface.co',
    '.huggingface.co',
    '.hf.co'
  ]
}

/**
 * Where the newest release is asked for. The address itself is a moving target,
 * which is why only the tag is taken from it: everything after that is built
 * from the tag, so the checksum list and the binary always come from the same
 * release even if a newer one lands in between.
 */
export const YTDLP_LATEST_URL = 'https://github.com/yt-dlp/yt-dlp/releases/latest'
export const YTDLP_RELEASE_ROOT = 'https://github.com/yt-dlp/yt-dlp/releases/download'

/**
 * The release tag out of a `releases/latest` redirect, or null when the answer
 * is not a tag address. Only the shape yt-dlp uses is accepted: a date,
 * optionally followed by a build time.
 */
export function ytdlpTagFromLocation(location: string | string[] | undefined): string | null {
  const value = Array.isArray(location) ? location[0] : location
  if (!value) return null
  const match = /\/releases\/tag\/([^/?#]+)\/?$/.exec(value)
  if (!match) return null
  const tag = decodeURIComponent(match[1])
  return /^\d{4}\.\d{2}\.\d{2}(\.\d+)?$/.test(tag) ? tag : null
}

export function ytdlpAssetName(platform: NodeJS.Platform): string {
  return platform === 'win32' ? 'yt-dlp.exe' : 'yt-dlp'
}

export function ytdlpAssetUrl(platform: NodeJS.Platform): string {
  return `${YTDLP_RELEASE_BASE}/${ytdlpAssetName(platform)}`
}

export function ffmpegAssetName(platform: NodeJS.Platform): string {
  return platform === 'win32' ? 'ffmpeg.exe' : 'ffmpeg'
}

export interface ChecksumEntry {
  /** The file name the list gives, which is what the download URL must use. */
  name: string
  sha256: string
}

/**
 * The one entry in a checksum list whose file name is `assetName`, or ends with
 * `-assetName` where the publisher puts its build number in front (BtbN names
 * its archives `ffmpeg-N-129876-g...-win64-gpl.zip`).
 *
 * Handles the `sha256sum` layout yt-dlp and BtbN publish (`<hex>  <name>`), the
 * `*name` binary marker, and paths in front of the name. A line whose digest is
 * not a digest is skipped rather than returned.
 */
export function checksumEntry(text: string, assetName: string): ChecksumEntry | null {
  for (const line of text.split(/\r?\n/)) {
    const parts = line.trim().split(/\s+/)
    if (parts.length < 2) continue
    const hash = parts[0]
    if (!/^[0-9a-f]{64}$/i.test(hash)) continue
    const listed = parts[parts.length - 1].replace(/^\*/, '')
    const name = listed.slice(listed.lastIndexOf('/') + 1)
    if (name === assetName || name.endsWith(`-${assetName}`)) {
      return { name, sha256: hash.toLowerCase() }
    }
  }
  return null
}

/** The digest a checksum list gives for one file, or null when it lists none. */
export function checksumFor(text: string, assetName: string): string | null {
  return checksumEntry(text, assetName)?.sha256 ?? null
}

/** A sidecar file holding one bare digest, the way gyan publishes its own. */
export function singleChecksum(text: string): string | null {
  const match = /^[0-9a-f]{64}$/i.exec(text.trim())
  return match ? match[0].toLowerCase() : null
}

export function hostAllowed(hostname: string, allowedHosts: string[]): boolean {
  const host = hostname.toLowerCase()
  return allowedHosts.some((entry) => {
    const rule = entry.toLowerCase()
    if (rule.startsWith('.')) return host === rule.slice(1) || host.endsWith(rule)
    return host === rule
  })
}

/**
 * Refuse a download address the app should not be fetching a binary from.
 *
 * Called for the first URL and again for every redirect, which is what stops a
 * https link being walked down to http, or off to a host nobody approved.
 */
export function assertDownloadUrl(rawUrl: string, policy: DownloadPolicy): void {
  let url: URL
  try {
    url = new URL(rawUrl)
  } catch {
    throw new Error(`Not a valid download address: ${rawUrl}`)
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') {
    throw new Error(`Refused a download over ${url.protocol}`)
  }
  if (policy.httpsOnly && url.protocol !== 'https:') {
    throw new Error(`Refused an unencrypted download from ${url.host || rawUrl}`)
  }
  if (!hostAllowed(url.hostname, policy.allowedHosts)) {
    throw new Error(`Refused a download from ${url.hostname}: Nazzel only installs tools from its own sources`)
  }
}
