/**
 * What to suggest next, and why.
 *
 * Content-based, not a black box: every suggestion is scored from the topics he
 * chose, the channels he picked, and what he has actually done (started,
 * finished). Nothing leaves the machine, and anything that cannot explain
 * itself in one short line is not shown at all.
 */
export interface Candidate {
  videoId: string
  title: string
  channel: string
  durationSeconds: number | null
}

export interface Signals {
  interests: string[]
  preferredChannels: string[]
  /** Channels by id, for their category. */
  channelTopics: Record<string, string>
  /** Per lesson: how far he got. */
  progress: Record<string, { seconds: number; total: number | null }>
  /** Lessons he has in playlists. */
  saved: string[]
}

export interface Suggestion {
  lesson: Candidate
  score: number
  reason: string
}

const finished = (entry: { seconds: number; total: number | null } | undefined): boolean =>
  Boolean(entry && entry.total && entry.seconds >= entry.total - 20)

export function suggest(candidates: Candidate[], signals: Signals, limit = 3): Suggestion[] {
  const scored: Suggestion[] = []

  for (const lesson of candidates) {
    let score = 0
    /** Higher wins when several apply: what he did beats what he picked. */
    const reasons: Array<{ weight: number; text: string }> = []
    const topic = signals.channelTopics[lesson.channel]

    if (signals.interests.length === 0 && signals.preferredChannels.length === 0) {
      // A fresh install still gets a sensible order instead of an empty screen.
      score += 1
      reasons.push({ weight: 1, text: 'بداية مقترحة' })
    }

    if (topic && signals.interests.includes(topic)) {
      score += 3
      reasons.push({ weight: 2, text: `لأنك اخترت ${topic}` })
    }
    if (signals.preferredChannels.includes(lesson.channel)) {
      score += 4
      reasons.push({ weight: 3, text: `لأنك اخترت ${lesson.channel}` })
    }

    const place = signals.progress[lesson.videoId]
    if (place && !finished(place) && place.seconds > 30) {
      score += 6
      reasons.push({ weight: 5, text: 'كمّلت جزء منه ولسه فاضل' })
    }
    if (finished(place)) score -= 5
    if (signals.saved.includes(lesson.videoId)) {
      score += 2
      reasons.push({ weight: 4, text: 'من قوايمك' })
    }

    if (score > 0) {
      reasons.sort((a, b) => b.weight - a.weight)
      scored.push({ lesson, score, reason: reasons[0]?.text ?? 'مقترح ليك' })
    }
  }

  scored.sort((a, b) => b.score - a.score || a.lesson.title.length - b.lesson.title.length)
  const seen = new Set<string>()
  const out: Suggestion[] = []
  for (const item of scored) {
    // One suggestion per channel keeps the row varied rather than one sheikh's list.
    if (seen.has(item.lesson.channel)) continue
    seen.add(item.lesson.channel)
    out.push(item)
    if (out.length >= limit) break
  }
  return out
}
