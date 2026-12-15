/**
 * Playing a lesson without downloading it first.
 *
 * The engine can hand back the address of the audio or video stream itself, so
 * the app plays it in its own player instead of handing the person a provider's
 * embed frame. A downloaded file is preferred when one exists: it is the only
 * form that works offline, and it never expires.
 */
import { spawn } from 'node:child_process'
import { bi } from '../../shared/i18n-error.js'
import type { YtDlpTool } from './ytdlp.js'

export interface StreamSource {
  /** file:// for a downloaded file, https:// for a live stream address. */
  url: string
  local: boolean
  kind: 'audio' | 'video'
}

export interface StreamOptions {
  tool: YtDlpTool
  url: string
  kind: 'audio' | 'video'
  /** A downloaded copy on disk, when the person already has one. */
  localPath?: string | null
  cookiesFromBrowser?: string | null
  timeoutMs?: number
}

const AUDIO_SELECTOR = 'bestaudio[ext=m4a]/bestaudio/best'
const VIDEO_SELECTOR = 'best[height<=720][acodec!=none]/best[acodec!=none]/best'

function firstUrl(stdout: string): string | null {
  for (const line of stdout.split(/\r?\n/)) {
    const value = line.trim()
    if (/^https?:\/\//i.test(value)) return value
  }
  return null
}

/** The address the player should load for this lesson. */
export function resolveStream(options: StreamOptions): Promise<StreamSource> {
  if (options.localPath) {
    return Promise.resolve({ url: `file://${options.localPath.split('\\').join('/')}`, local: true, kind: options.kind })
  }

  const args = [
    ...options.tool.args,
    '--no-playlist',
    '--no-warnings',
    '--no-colors',
    '--socket-timeout',
    '20',
    '-f',
    options.kind === 'audio' ? AUDIO_SELECTOR : VIDEO_SELECTOR,
    '-g'
  ]
  if (options.cookiesFromBrowser) args.push('--cookies-from-browser', options.cookiesFromBrowser)
  args.push(options.url)

  return new Promise((resolve, reject) => {
    let stdout = ''
    let stderr = ''
    let child
    try {
      child = spawn(options.tool.command, args, { windowsHide: true })
    } catch (err) {
      reject(new Error(bi('مش قادرين نشغّل الدرس دلوقتي. جرّب تاني.', String(err))))
      return
    }
    const timer = setTimeout(() => {
      child.kill()
      reject(new Error(bi('الشبكة بطيئة والدرس مش جاي. جرّب تاني بعد شوية.', 'stream resolve timed out')))
    }, options.timeoutMs ?? 30_000)
    child.stdout?.on('data', (d) => {
      stdout += d.toString()
    })
    child.stderr?.on('data', (d) => {
      stderr += d.toString()
    })
    child.on('error', () => {
      clearTimeout(timer)
      reject(new Error(bi('مش قادرين نوصل للدرس ده دلوقتي.', 'spawn failed')))
    })
    child.on('close', () => {
      clearTimeout(timer)
      const url = firstUrl(stdout)
      if (url) {
        resolve({ url, local: false, kind: options.kind })
        return
      }
      reject(
        new Error(
          bi(
            'الدرس ده مش متاح للتشغيل دلوقتي. جرّب تنزّله، ولو برضه مش شغال يبقى مش متاح.',
            stderr.trim() || 'no stream url'
          )
        )
      )
    })
  })
}
