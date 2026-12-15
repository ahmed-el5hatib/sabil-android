import { useMemo, useState } from 'react'
import { groupReciters } from '@core/src/shared/mushaf'
import { count, pageNumber } from '@core/src/shared/numerals'
import { Ltr, Num } from '@core/src/renderer/src/components/Num'
import { downloadTrack, isDownloaded } from '../downloads'
import { RECITERS, SURA_NAMES, suraQueue, type Reciter } from '../player/queue'
import type { Track } from '../player/types'

interface Props {
  favouriteReciters: string[]
  onToggleFavouriteReciter: (id: string) => void
  onPlay: (queue: Track[], index: number) => void
}

/**
 * التلاوات: تسجيلات mp3quran.net، بتتسمع في الخلفية وبتتنزّل أوفلاين.
 */
export default function Recitations({
  favouriteReciters,
  onToggleFavouriteReciter,
  onPlay
}: Props): React.JSX.Element {
  const [query, setQuery] = useState('')
  const [picked, setPicked] = useState<Reciter | null>(null)
  const [dlFeedback, setDlFeedback] = useState<Record<number, string>>({})

  const groups = useMemo(
    () => groupReciters(RECITERS, favouriteReciters, query),
    [favouriteReciters, query]
  )
  const shownCount = useMemo(() => groups.reduce((sum, g) => sum + g.items.length, 0), [groups])

  if (picked) {
    const queue = suraQueue(picked)
    return (
      <section className="page">
        <header className="page-head">
          <div>
            <button type="button" className="ghost-button small" onClick={() => setPicked(null)}>
              رجوع للقرّاء
            </button>
            <h1 className="display">{picked.name}</h1>
            <p className="muted small">
              {picked.rewaya} · {picked.style} · <Num>{count(picked.suras, true)}</Num> سورة
            </p>
            {picked.suras < 114 ? (
              <p className="notice" style={{ marginTop: 8 }}>
                النسخة دي من القارئ فيها <Num>{count(picked.suras, true)}</Num> سورة بس من أصل{' '}
                <Num>١١٤</Num> على المصدر؛ لو سورة مش موجودة هيظهر لك تنبيه واضح.
              </p>
            ) : null}
          </div>
        </header>

        <ul className="m-sura-list">
          {SURA_NAMES.map((sura, index) => {
            const track = queue[index]
            const saved = isDownloaded(track)
            return (
              <li key={sura.n} className="m-sura-row">
                <button type="button" className="m-sura" onClick={() => onPlay(queue, index)}>
                  <span className="m-sura-n">
                    <Num>{pageNumber(sura.n)}</Num>
                  </span>
                  <span className="m-sura-name">{sura.name}</span>
                  <span className="m-sura-meta">
                    <Num>{count(sura.ayahs, true)}</Num> {sura.ayahs >= 3 && sura.ayahs <= 10 ? 'آيات' : 'آية'}
                  </span>
                </button>
                <button
                  type="button"
                  className="ghost-button small"
                  disabled={saved}
                  onClick={() => {
                    downloadTrack(track)
                    setDlFeedback((prev) => ({ ...prev, [sura.n]: 'بينزّل…' }))
                  }}
                >
                  {saved ? 'محمّلة' : dlFeedback[sura.n] ?? 'نزّل'}
                </button>
              </li>
            )
          })}
        </ul>
      </section>
    )
  }

  return (
    <section className="page">
      <header className="page-head">
        <div>
          <h1 className="display">التلاوات</h1>
          <p className="muted">
            تسجيلات <Ltr>mp3quran.net</Ltr>، بتتسمع في الخلفية وتتنزّل أوفلاين.
          </p>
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
        <Num>{count(shownCount)}</Num> قارئ
      </p>

      {groups.map((group) => (
        <section key={group.title} className="m-reciter-group">
          <h2 className="m-reciter-group-title">
            <span>{group.title}</span>
            <span className="muted small">
              <Num>{count(group.items.length)}</Num>
            </span>
          </h2>
          <ul className="m-reciter-list">
            {group.items.map((reciter) => {
              const starred = favouriteReciters.includes(reciter.id)
              return (
                <li key={reciter.id} className="m-reciter-row">
                  <button
                    type="button"
                    className={`star-btn${starred ? ' active' : ''}`}
                    aria-label={starred ? 'شيل من المفضلة' : 'مفضّل'}
                    onClick={() => onToggleFavouriteReciter(reciter.id)}
                  >
                    {starred ? '★' : '☆'}
                  </button>
                  <button type="button" className="m-reciter" onClick={() => setPicked(reciter)}>
                    <span className="m-reciter-text">
                      <span className="m-reciter-name">{reciter.name}</span>
                      <span className="m-reciter-meta">
                        {reciter.rewaya} · {reciter.style}
                      </span>
                    </span>
                    <span className="m-reciter-count">
                      <Num>{count(reciter.suras, true)}</Num> سورة
                    </span>
                  </button>
                </li>
              )
            })}
          </ul>
        </section>
      ))}
    </section>
  )
}
