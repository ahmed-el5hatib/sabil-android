import type { WirdDay } from '../../../shared/types'
import { todayLabel } from '../lib/format'

interface Props {
  wird: WirdDay | null
  onShare: () => void
}

export default function Home({ wird, onShare }: Props): React.JSX.Element {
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
        <button type="button" className="ghost-button" onClick={onShare}>
          كارت الحمد لله
        </button>
      </header>

      <article className="card verse">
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
              <span className="badge">× {wird.dhikr.repeat}</span>
            ) : null}
          </div>
        </article>

        <article className="card">
          <h2 className="card-title">دعاء</h2>
          <p className="card-body">{wird.dua.text}</p>
          <div className="card-foot">
            <span className="ref">{wird.dua.ref}</span>
            {wird.dua.repeat && wird.dua.repeat > 1 ? <span className="badge">× {wird.dua.repeat}</span> : null}
          </div>
        </article>
      </div>

      <p className="muted small">
        الورد بيتغير لوحده كل يوم، وشغال من غير إنترنت. النصوص من مصدرها، والمرجع مكتوب معاها.
      </p>
    </section>
  )
}
