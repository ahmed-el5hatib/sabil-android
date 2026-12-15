import type { PlaybackPosition, WirdDay } from '../../../shared/types'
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
  return `${m}:${String(s).padStart(2, '0')}`
}

export default function Home({ wird, recent, onShare, onPlay }: Props): React.JSX.Element {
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
        </div>
      </header>

      <article className="card verse">
        <button type="button" className="verse-share" onClick={onShare}>
          شارك
        </button>
        <p className="display verse-text">{wird.verse.text}</p>
        <p className="ref">{wird.verse.ref}</p>
      </article>

      <div className="pair">
        <article className="card">
          <h2 className="card-title">ذكر</h2>
          <p className="card-body">{wird.dhikr.text}</p>
          <div className="card-foot">
            <span className="ref">{wird.dhikr.ref}</span>
            {wird.dhikr.repeat && wird.dhikr.repeat > 1 ? (
              <span className="badge">{wird.dhikr.repeat} مرة</span>
            ) : null}
          </div>
        </article>

        <article className="card">
          <h2 className="card-title">دعاء</h2>
          <p className="card-body">{wird.dua.text}</p>
          <div className="card-foot">
            <span className="ref">{wird.dua.ref}</span>
            {wird.dua.repeat && wird.dua.repeat > 1 ? <span className="badge">{wird.dua.repeat} مرة</span> : null}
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
