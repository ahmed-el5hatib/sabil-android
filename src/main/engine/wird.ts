/**
 * The daily wird, and whether it was actually done.
 *
 * Three items a day (آية، ذكر، دعاء) and a tick per item, kept by date on this
 * machine. A day counts as complete only when all three are ticked, so a streak
 * cannot be earned by ticking one thing and forgetting the rest.
 */
import fs from 'node:fs'
import path from 'node:path'

export interface WirdLog {
  /** dateKey → the item keys ticked that day. */
  days: Record<string, string[]>
}

export const WIRD_ITEMS = ['verse', 'dhikr', 'dua'] as const
export type WirdItemKey = (typeof WIRD_ITEMS)[number]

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
  const data = read(file)
  const current = new Set(data.days[dateKey] ?? [])
  if (done) current.add(item)
  else current.delete(item)
  const next = [...current].filter((entry): entry is WirdItemKey => (WIRD_ITEMS as readonly string[]).includes(entry))
  if (next.length === 0) delete data.days[dateKey]
  else data.days[dateKey] = next
  return write(file, data)
}

/** How many days in a row are complete, counting back from `today`. */
export function streak(data: WirdLog, today: string): number {
  let count = 0
  const cursor = new Date(`${today}T00:00:00Z`)
  for (;;) {
    const key = cursor.toISOString().slice(0, 10)
    const done = data.days[key] ?? []
    if (WIRD_ITEMS.every((item) => done.includes(item))) {
      count += 1
      cursor.setUTCDate(cursor.getUTCDate() - 1)
      continue
    }
    break
  }
  return count
}
