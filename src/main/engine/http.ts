import http from 'node:http'
import https from 'node:https'
import type { IncomingMessage } from 'node:http'
import { assertDownloadUrl, type DownloadPolicy } from '../../shared/tool-sources.js'

/** A response that also knows the address it finally came from, after redirects. */
export interface HttpResponse extends IncomingMessage {
  finalUrl: string
}

export const USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) ' +
  'Chrome/131.0.0.0 Safari/537.36 Sabil/0.1'

export interface RequestOptions {
  headers?: Record<string, string>
  timeoutMs?: number
  method?: string
  maxRedirects?: number
  /**
   * Rules a download address has to satisfy. When set, they are checked on the
   * first URL and again on every redirect, so a chain cannot walk an https
   * download down to http or across to a host the app does not trust.
   */
  policy?: DownloadPolicy
}

/**
 * Start a GET request and resolve with the response headers in hand.
 * Redirects are followed (up to maxRedirects), so the caller can rely on
 * `response` being the body of the final resource.
 */
export function httpRequest(
  rawUrl: string,
  options: RequestOptions = {},
  redirectsLeft = options.maxRedirects ?? 5
): Promise<HttpResponse> {
  const { headers = {}, timeoutMs = 30_000, method = 'GET' } = options

  return new Promise((resolve, reject) => {
    let url: URL
    try {
      url = new URL(rawUrl)
    } catch {
      reject(new Error(`Not a valid URL: ${rawUrl}`))
      return
    }
    if (url.protocol !== 'http:' && url.protocol !== 'https:') {
      reject(new Error(`Unsupported protocol ${url.protocol} (http and https only)`))
      return
    }
    if (options.policy) {
      try {
        assertDownloadUrl(url.toString(), options.policy)
      } catch (err) {
        reject(err instanceof Error ? err : new Error(String(err)))
        return
      }
    }

    const lib = url.protocol === 'https:' ? https : http
    const req = lib.request(
      {
        protocol: url.protocol,
        hostname: url.hostname,
        port: url.port || undefined,
        path: `${url.pathname}${url.search}`,
        method,
        headers: {
          'User-Agent': USER_AGENT,
          Accept: '*/*',
          'Accept-Encoding': 'identity',
          ...headers
        }
      },
      (res) => {
        const status = res.statusCode ?? 0
        const location = res.headers.location
        if ([301, 302, 303, 307, 308].includes(status) && location && redirectsLeft > 0) {
          res.resume()
          const next = new URL(location, url).toString()
          httpRequest(next, options, redirectsLeft - 1).then(resolve, reject)
          return
        }
        // The caller needs the final address to resolve the page's relative
        // links: a redirect to another host would otherwise point every link at
        // the wrong site.
        ;(res as HttpResponse).finalUrl = url.toString()
        resolve(res as HttpResponse)
      }
    )

    req.setTimeout(timeoutMs, () => {
      req.destroy(new Error('Connection timed out'))
    })
    req.on('error', reject)
    req.end()
  })
}

export function filenameFromDisposition(value: string | string[] | undefined): string | null {
  const header = Array.isArray(value) ? value[0] : value
  if (!header) return null

  const extended = /filename\*\s*=\s*([^']*)'[^']*'([^;]+)/i.exec(header)
  if (extended) {
    try {
      return decodeURIComponent(extended[2].trim().replace(/^"|"$/g, ''))
    } catch {
      return extended[2].trim().replace(/^"|"$/g, '')
    }
  }
  const plain = /filename\s*=\s*("([^"]*)"|([^;]+))/i.exec(header)
  if (plain) {
    const raw = (plain[2] ?? plain[3] ?? '').trim()
    if (raw) return raw
  }
  return null
}
