import { useEffect, useMemo, useState } from 'react'
import type { WirdDay } from '../../../shared/types'
import { countWords, toArabicDigits } from '../lib/format'

interface SeriesEntry {
  title: string
  author: string
  channelId: string
  channelName?: string
  playlistId: string
  episodes: number
  category: string
  kind: 'podcast' | 'videos'
}

interface Props {
  wird: WirdDay | null
  onOpenWird: () => void
}

/**
 * The landing screen: something to listen to, and the daily habit on top of it.
 *
 * Lessons come first, because that is what he opens the app for. The wird keeps
 * its place as a card that shows how far he got today and opens the full screen.
 */
export default function Landing({ wird, onOpenWird }: Props): React.JSX.Element {
  const [series, setSeries] = useState<SeriesEntry[]>([])
  const [category, setCategory] = useState<string | null>('تفسير')
  const [done, setDone] = useState(0)
  const [streak, setStreak] = useState(0)

  useEffect(() => {
    void (async () => {
      const data = (await window.sabil.series()) as { series: SeriesEntry[] }
      setSeries(data.series ?? [])
    })()
  }, [])

  useEffect(() => {
    void (async () => {
      if (!wird) return
      const log = (await window.sabil.wirdLog()) as { days: Record<string, string[]>; streak: number }
      setDone((log.days[wird.dateKey] ?? []).length)
      setStreak(log.streak ?? 0)
    })()
  }, [wird])

  /** Categories in the order they should be read, each with its series count. */
  const categories = useMemo(() => {
    const counts = new Map<string, number>()
    for (const entry of series) counts.set(entry.category, (counts.get(entry.category) ?? 0) + 1)
    const order = ['تفسير', 'تجويد', 'حديث', 'عقيدة', 'فقه', 'سيرة', 'تزكية', 'بودكاست', 'تلاوات', 'دروس عامة']
    return [...counts.entries()]
      .sort((a, b) => order.indexOf(a[0]) - order.indexOf(b[0]))
      .map(([name, total]) => ({ name, total }))
  }, [series])

  /** One group per teacher, so a category reads as people and their series. */
  const groups = useMemo(() => {
    const list = category ? series.filter((entry) => entry.category === category) : series
    const byAuthor = new Map<string, SeriesEntry[]>()
    for (const entry of list) {
      const author = entry.author || 'غير معروف'
      byAuthor.set(author, [...(byAuthor.get(author) ?? []), entry])
    }
    return [...byAuthor.entries()]
      .map(([author, items]) => ({
        author,
        items: items.sort((a, b) => b.episodes - a.episodes)
      }))
      .sort((a, b) => b.items.length - a.items.length)
  }, [series, category])

  return (
    <section className="page landing">
      {wird ? (
        <article className="card wird-card compact">
          <div className="wird-line">
            <div>
              <h2 className="card-title">ورد اليوم</h2>
              <p className="muted small">
                {done === 0 ? 'لسه ما بدأتش' : `خلصت ${countWords(done)} من ثلاثة`}
                {streak > 0 ? ` · ${streak === 1 ? 'يوم واحد' : `${countWords(streak)} أيام`} ورا بعض` : ''}
              </p>
            </div>
            <button type="button" className="ghost-button small" onClick={onOpenWird}>
              افتح الورد
            </button>
          </div>
        </article>
      ) : null}

      <div className="landing-cats">
        <button
          type="button"
          className={`chip${category === null ? ' active' : ''}`}
          onClick={() => setCategory(null)}
        >
          الكل
        </button>
        {categories.map((entry) => (
          <button
            key={entry.name}
            type="button"
            className={`chip${category === entry.name ? ' active' : ''}`}
            onClick={() => setCategory(entry.name)}
          >
            {entry.name}
            <span className="chip-count">{toArabicDigits(entry.total)}</span>
          </button>
        ))}
      </div>

      <div className="landing-series">
        {groups.length === 0 ? (
          <p className="muted small">مفيش دروس في القسم ده لسه.</p>
        ) : (
          groups.map((group) => (
            <section key={group.author} className="series-group">
              <h3 className="series-author">
                {group.author}
                <span className="series-author-count">{toArabicDigits(group.items.length)} سلاسل</span>
              </h3>
              <ul className="series-list">
                {group.items.map((entry) => (
                  <li key={entry.playlistId || entry.title} className="series-row">
                    <button
                      type="button"
                      className="series-title"
                      title="افتح القائمة على يوتيوب"
                      onClick={() =>
                        void window.sabil.openExternal(`https://www.youtube.com/playlist?list=${entry.playlistId}`)
                      }
                    >
                      {entry.title}
                    </button>
                    <span className="series-meta">
                      {toArabicDigits(entry.episodes)} حلقة
                      {category === null ? ` · ${entry.category}` : ''}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          ))
        )}
      </div>

    </section>
  )
}
