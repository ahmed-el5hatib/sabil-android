/**
 * The daily wird: which three items a day carries, and whether they were done.
 *
 * Pure functions only, so the desktop main process and the mobile app answer
 * the same question the same way. The file on disk (or the phone's storage) is
 * the caller's business.
 */
import type { WirdDay, WirdItem } from './types.js'

export interface WirdLog {
  /** dateKey → the item keys ticked that day. */
  days: Record<string, string[]>
}

export const WIRD_ITEMS = ['verse', 'dhikr', 'dua'] as const
export type WirdItemKey = (typeof WIRD_ITEMS)[number]

const MS_PER_DAY = 86_400_000

/** The day the cycle is counted from; the same anchor on every platform. */
export const WIRD_ANCHOR = Date.UTC(2026, 0, 1)

/** The local calendar day, so a day changes at the person's midnight. */
export function dateKey(now = new Date()): string {
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
}

export function dayNumber(now = new Date()): number {
  const today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate())
  return Math.floor((today - WIRD_ANCHOR) / MS_PER_DAY)
}

export function pick<T>(list: T[], index: number): T {
  const at = ((index % list.length) + list.length) % list.length
  return list[at]
}

export interface WirdContent {
  verses: WirdItem[]
  adhkar: WirdItem[]
  duas: WirdItem[]
}

/** Today's three items, from the shipped content. */
export function wirdFor(content: WirdContent, now = new Date()): WirdDay {
  const day = dayNumber(now)
  return {
    dateKey: dateKey(now),
    verse: pick(content.verses, day),
    dhikr: pick(content.adhkar, day),
    dua: pick(content.duas, Math.floor(day / 2))
  }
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

/** The log after one tick, unchanged in shape from what the desktop writes. */
export function toggleItem(data: WirdLog, dateKey: string, item: WirdItemKey, done: boolean): WirdLog {
  const days = { ...data.days }
  const current = new Set(days[dateKey] ?? [])
  if (done) current.add(item)
  else current.delete(item)
  const next = [...current].filter((entry): entry is WirdItemKey => (WIRD_ITEMS as readonly string[]).includes(entry))
  if (next.length === 0) delete days[dateKey]
  else days[dateKey] = next
  return { days }
}
