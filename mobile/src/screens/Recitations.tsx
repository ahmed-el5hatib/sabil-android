import { useMemo, useState } from 'react'
import suraNames from '../../../src/shared/content/sura-names.json'
import { normaliseArabic } from '../../../src/renderer/src/lib/arabic'
import { count, toArabicDigits } from '../../../src/renderer/src/lib/format'
import { RECITERS, suraQueue, type Reciter } from '../player/queue'
import type { Track } from '../player/types'


/**
 * التلاوات: mp3quran's editions, played by our own player.
 *
 * The files are not bundled and not copied: the phone streams them from
 * mp3quran's CDN, which is what their terms allow, and the credits are in the
 * About screen.
 */
export default function Recitations({
  onPlay
}: {
  onPlay: (queue: Track[], index: number) => void
}): React.JSX.Element {
  const [query, setQuery] = useState('')
  const [picked, setPicked] = useState<Reciter | null>(null)

  const shown = useMemo(() => {
    const needle = normaliseArabic(query)
    if (!needle) return RECITERS
    return RECITERS.filter(
      (entry) => normaliseArabic(entry.name).includes(needle) || normaliseArabic(entry.rewaya).includes(needle)
    )
  }, [query])

  if (picked) {
    const queue: Track[] = suraQueue(picked)
    return (
      <section className="page">
        <header className="page-head">
          <div>
            <button type="button" className="ghost-button small" onClick={() => setPicked(null)}>
              رجوع للقرّاء
            </button>
            <h1 className="display">{picked.name}</h1>
            <p className="muted small">
              {picked.rewaya} · {picked.style} · {count(picked.suras)} سورة
            </p>
          </div>
        </header>
        <ul className="m-sura-list">
          {suraNames.map((sura, index) => (
            <li key={sura.n}>
              <button type="button" className="m-sura" onClick={() => onPlay(queue, index)}>
                <span className="m-sura-n">{toArabicDigits(sura.n)}</span>
                <span className="m-sura-name">{sura.name}</span>
                <span className="m-sura-meta">{toArabicDigits(sura.ayahs)} آية</span>
              </button>
            </li>
          ))}
        </ul>
      </section>
    )
  }

  return (
    <section className="page">
      <header className="page-head">
        <div>
          <h1 className="display">التلاوات</h1>
          <p className="muted">تسجيلات mp3quran، بتتسمع من عندهم وقت التشغيل.</p>
        </div>
      </header>

      <input
        className="input m-search"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        placeholder="دوّر على قارئ أو رواية"
        aria-label="بحث في القرّاء"
      />

      <p className="muted small">
        <span dir="ltr">{count(shown.length)}</span> قارئ
      </p>

      <ul className="m-reciter-list">
        {shown.map((reciter) => (
          <li key={reciter.id}>
            <button type="button" className="m-reciter" onClick={() => setPicked(reciter)}>
              <span className="m-play-dot" aria-hidden="true">▶</span>
              <span className="m-reciter-text">
                <span className="m-reciter-name">{reciter.name}</span>
                <span className="m-reciter-meta">
                  {reciter.rewaya} · {reciter.style}
                </span>
              </span>
              <span className="m-reciter-count">{toArabicDigits(reciter.suras)} سورة</span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  )
}
