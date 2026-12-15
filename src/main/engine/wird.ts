/**
 * The wird log on disk. The rules — which items, what a streak is, what a tick
 * does — live in the shared core so the phone answers the same way.
 */
import fs from 'node:fs'
import path from 'node:path'
import {
  WIRD_ITEMS,
  streak as streakOf,
  toggleItem as toggleIn,
  type WirdItemKey,
  type WirdLog
} from '../../shared/wird.js'

export { WIRD_ITEMS }
export type { WirdItemKey, WirdLog }

function read(file: string): WirdLog {
  try {
    const parsed = JSON.parse(fs.readFileSync(file, 'utf8')) as WirdLog
    if (!parsed || typeof parsed.days !== 'object' || parsed.days === null) return { days: {} }
    return { days: parsed.days }
  } catch {
    return { days: {} }
  }
}

function write(file: string, data: WirdLog): WirdLog {
  fs.mkdirSync(path.dirname(file), { recursive: true })
  const tmp = `${file}.tmp`
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2), 'utf8')
  fs.renameSync(tmp, file)
  return data
}

export function logFor(file: string): WirdLog {
  return read(file)
}

export function toggleItem(file: string, dateKey: string, item: WirdItemKey, done: boolean): WirdLog {
  return write(file, toggleIn(read(file), dateKey, item, done))
}

export function streak(data: WirdLog, today: string): number {
  return streakOf(data, today)
}
