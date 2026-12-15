import { useEffect, useState } from 'react'
import type { PlaybackPosition, WirdDay } from '../../../shared/types'
import { count, countWords, toArabicDigits } from '../lib/format'
import { todayLabel } from '../lib/format'
import type { Track } from './Player'

interface Props {
  wird: WirdDay | null
  recent: PlaybackPosition[]
  onShare: () => void
  onPlay: (track: Track) => void
}

function clock(seconds: number): string {
  const total = Math.max(0, Math.floor(seconds))
  const m = Math.floor(total / 60)
  const s = total % 60
  return toArabicDigits(`${m}:${String(s).padStart(2, '0')}`)
}

const ITEMS = [
  { key: 'verse', label: 'الآية' },
  { key: 'dhikr', label: 'الذكر' },
  { key: 'dua', label: 'الدعاء' }
] as const

export default function Home({ wird, recent, onShare, onPlay }: Props): React.JSX.Element {
  const [done, setDone] = useState<string[]>([])
  const [streak, setStreak] = useState(0)

  useEffect(() => {
    void (async () => {
      const log = (await window.sabil.wirdLog()) as { days: Record<string, string[]>; streak: number }
      setStreak(log.streak ?? 0)
    })()
  }, [])

  useEffect(() => {
    if (!wird) return
    void (async () => {
      const log = (await window.sabil.wirdLog()) as { days: Record<string, string[]> }
      setDone(log.days[wird.dateKey] ?? [])
    })()
  }, [wird])

  const toggle = async (key: string): Promise<void> => {
    if (!wird) return
    const next = done.includes(key) ? done.filter((entry) => entry !== key) : [...done, key]
    const result = (await window.sabil.wirdToggle(wird.dateKey, key, next.includes(key))) as {
      days: Record<string, string[]>
      streak: number
    }
    setDone(result.days[wird.dateKey] ?? [])
    setStreak(result.streak)
  }

  const tick = (key: string): React.JSX.Element => (
    <button
      type="button"
      className={`wird-tick${done.includes(key) ? ' on' : ''}`}
      onClick={() => void toggle(key)}
      aria-pressed={done.includes(key)}
    >
      {done.includes(key) ? '✓ تم' : 'علّمت'}
    </button>
  )

  if (!wird) {
    return (
      <section className="page">
        <p className="muted">بيتجهّز…</p>
      </section>
    )
  }

  return (
    <section className="page home">
      <header className="page-head">
        <div>
          <h1 className="display">ورد اليوم</h1>
          <p className="muted">{todayLabel()}</p>
          <p className="muted small wird-progress">
            خلصت {countWords(done.length)} من ثلاثة
            {streak > 0 ? ` · ${streak === 1 ? 'يوم واحد' : `${countWords(streak)} أيام`} ورا بعض` : ''}
          </p>
        </div>
      </header>

      <article className="card verse">
        <button type="button" className="verse-share" onClick={onShare}>
          شارك
        </button>
        <p className="display verse-text">{wird.verse.text}</p>
        <div className="card-foot">
          <span className="ref">{wird.verse.ref}</span>
          {tick('verse')}
        </div>
      </article>

      <div className="pair">
        <article className="card">
          <h2 className="card-title">ذكر</h2>
          <p className="card-body">{wird.dhikr.text}</p>
          <div className="card-foot">
            <span className="ref">{wird.dhikr.ref}</span>
            {wird.dhikr.repeat && wird.dhikr.repeat > 1 ? (
              <span className="badge">{count(wird.dhikr.repeat)} مرة</span>
            ) : null}
            {tick('dhikr')}
          </div>
        </article>

        <article className="card">
          <h2 className="card-title">دعاء</h2>
          <p className="card-body">{wird.dua.text}</p>
          <div className="card-foot">
            <span className="ref">{wird.dua.ref}</span>
            {wird.dua.repeat && wird.dua.repeat > 1 ? <span className="badge">{count(wird.dua.repeat)} مرة</span> : null}
            {tick('dua')}
          </div>
        </article>
      </div>

      {recent.length > 0 ? (
        <article className="card">
          <h2 className="card-title">كمّل اللي بدأته</h2>
          <div className="continue">
            {recent.slice(0, 3).map((item) => (
              <button
                key={item.videoId}
                type="button"
                className="continue-item"
                onClick={() =>
                  onPlay({
                    videoId: item.videoId,
                    title: item.title,
                    channel: item.channel,
                    durationSeconds: item.durationSeconds,
                    kind: 'audio'
                  })
                }
              >
                <span className="clamp">{item.title}</span>
                <span className="muted small">{clock(item.seconds)}</span>
              </button>
            ))}
          </div>
        </article>
      ) : null}

      <p className="muted small home-foot">
        الورد بيتغير لوحده كل يوم، وشغال من غير إنترنت. النصوص من مصدرها، والمرجع مكتوب معاها.
      </p>
    </section>
  )
}
