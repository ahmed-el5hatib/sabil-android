import * as fs from 'node:fs'
import * as path from 'node:path'

/** The settings shape and defaults live in the shared core; this file only keeps them on disk. */
export { defaultSettings, normalizeSettings } from '../../shared/settings.js'

export function readJson<T>(file: string, fallback: T): T {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8')) as T
  } catch {
    return fallback
  }
}

export function writeJson(file: string, value: unknown): void {
  try {
    fs.mkdirSync(path.dirname(file), { recursive: true })
    const tmp = `${file}.part`
    fs.writeFileSync(tmp, `${JSON.stringify(value, null, 2)}\n`, 'utf8')
    fs.renameSync(tmp, file)
  } catch {
    /* settings and caches are a convenience; a failed write must not break the app */
  }
}
