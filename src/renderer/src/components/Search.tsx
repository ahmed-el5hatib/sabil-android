import { useEffect, useMemo, useRef, useState } from 'react'
import type { Channel, DuaCategory } from '../../../shared/types'
import { normaliseArabic } from '../lib/arabic'
import { count } from '../lib/format'
import type { Track } from './Player'

interface LessonHit {
  videoId: string
  title: string
  channel: string
  durationSeconds: number | null
}

interface SuraHit {
  n: number
  name: string
  page: number
}

interface AyahHit {
  number: number
  sura: number
  aya: number
  text: string
  page: number
}

interface DuaHit {
  category: string
  text: string
  ref: string
}

interface Props {
  channels: Channel[]
  duas: DuaCategory[]
  onClose: () => void
  onPlay: (track: Track) => void
  onOpenChannel: (id: string) => void
  onOpenPage: (page: number) => void
  onOpenDuas: () => void
}

type Group = { title: string; rows: Array<{ key: string; label: string; sub: string; run: () => void }> }

/**
 * One field over everything the app already holds.
 *
 * Matching folds Arabic spellings together (hamza forms, ta marbuta, alef
 * maqsura, tashkeel), and an exact title match is ranked above a body match.
 */
export default function Search({
  channels,
  duas,
  onClose,
  onPlay,
  onOpenChannel,
  onOpenPage,
  onOpenDuas
}: Props): React.JSX.Element {
  const [query, setQuery] = useState('')
  const [lessons, setLessons] = useState<LessonHit[]>([])
  const [suras, setSuras] = useState<SuraHit[]>([])
  const [ayahs, setAyahs] = useState<AyahHit[]>([])
  const inputRef = useRef<HTMLInputElement | null>(null)

  useEffect(() => {
    inputRef.current?.focus()
    void (async () => {
      setLessons(((await window.sabil.lessonsIndex()) as LessonHit[]) ?? [])
      setSuras(((await window.sabil.suraPages()) as SuraHit[]) ?? [])
    })()
  }, [])

  useEffect(() => {
    const onKey = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  // Ayat come from the mushaf's own search, so they match the text we ship.
  useEffect(() => {
    const needle = query.trim()
    if (normaliseArabic(needle).length < 2) {
      setAyahs([])
      return
    }
    let alive = true
    const timer = setTimeout(() => {
      void (async () => {
        try {
          const result = (await window.sabil.mushafSearch(needle)) as { matches: AyahHit[] }
          if (alive) setAyahs(result.matches ?? [])
        } catch {
          if (alive) setAyahs([])
        }
      })()
    }, 180)
    return () => {
      alive = false
      clearTimeout(timer)
    }
  }, [query])

  const groups = useMemo<Group[]>(() => {
    const needle = normaliseArabic(query)
    if (!needle) return []

    const rank = (text: string): number => {
      const value = normaliseArabic(text)
      if (value === needle) return 0
      if (value.startsWith(needle)) return 1
      return 2
    }

    const lessonRows = lessons
      .filter((entry) => normaliseArabic(entry.title).includes(needle) || normaliseArabic(entry.channel).includes(needle))
      .sort((a, b) => rank(a.title) - rank(b.title) || a.title.length - b.title.length)
      .slice(0, 8)
      .map((entry) => ({
        key: `l-${entry.videoId}`,
        label: entry.title,
        sub: entry.channel,
        run: () =>
          onPlay({
            videoId: entry.videoId,
            title: entry.title,
            channel: entry.channel,
            durationSeconds: entry.durationSeconds ?? 0,
            kind: 'audio'
          })
      }))

    const channelRows = channels
      .filter((entry) => normaliseArabic(entry.name).includes(needle))
      .sort((a, b) => rank(a.name) - rank(b.name))
      .slice(0, 6)
      .map((entry) => ({
        key: `c-${entry.id}`,
        label: entry.name,
        sub: 'قناة',
        run: () => onOpenChannel(entry.id)
      }))

    const suraRows = suras
      .filter((entry) => normaliseArabic(entry.name).includes(needle))
      .sort((a, b) => rank(a.name) - rank(b.name))
      .slice(0, 6)
      .map((entry) => ({
        key: `s-${entry.n}`,
        label: `سورة ${entry.name}`,
        sub: `صفحة ${count(entry.page)}`,
        run: () => onOpenPage(entry.page)
      }))

    const duaRows: Array<{ key: string; label: string; sub: string; run: () => void }> = []
    for (const category of duas) {
      for (const item of category.items) {
        if (!normaliseArabic(item.text).includes(needle)) continue
        duaRows.push({
          key: `d-${category.id}-${duaRows.length}`,
          label: item.text.slice(0, 90),
          sub: category.title,
          run: () => onOpenDuas()
        })
        if (duaRows.length >= 5) break
      }
      if (duaRows.length >= 5) break
    }

    const ayahRows = ayahs.slice(0, 6).map((entry) => ({
      key: `a-${entry.number}`,
      label: entry.text.slice(0, 90),
      sub: `صفحة ${count(entry.page)}`,
      run: () => onOpenPage(entry.page)
    }))

    const out: Group[] = [
      { title: 'دروس', rows: lessonRows },
      { title: 'قنوات', rows: channelRows },
      { title: 'سور', rows: suraRows },
      { title: 'آيات', rows: ayahRows },
      { title: 'أدعية', rows: duaRows }
    ]
    return out.filter((group) => group.rows.length > 0)
  }, [query, lessons, channels, suras, ayahs, duas, onPlay, onOpenChannel, onOpenPage, onOpenDuas])

  const total = groups.reduce((sum, group) => sum + group.rows.length, 0)

  return (
    <div className="search-backdrop" onClick={onClose}>
      <div className="search-panel" onClick={(event) => event.stopPropagation()}>
        <input
          ref={inputRef}
          className="search-input"
          value={query}
          placeholder="دوّر في الدروس والقنوات والسور والآيات والأدعية"
          onChange={(event) => setQuery(event.target.value)}
        />
        <div className="search-results">
          {query.trim() === '' ? (
            <div className="search-hint">
              <p>دوّر باسم درس أو قناة أو سورة، أو بكلمة من آية أو دعاء.</p>
              <p className="muted small">Ctrl+K بيفتح الخانة دي من أي مكان، وEsc بيقفلها.</p>
            </div>
          ) : total === 0 ? (
            <p className="muted small">مفيش نتايج لـ «{query.trim()}».</p>
          ) : (
            groups.map((group) => (
              <section key={group.title} className="search-group">
                <h3 className="search-group-head">
                  <span>{group.title}</span>
                  <span className="muted small">{count(group.rows.length)}</span>
                </h3>
                <ul>
                  {group.rows.map((row) => (
                    <li key={row.key}>
                      <button
                        type="button"
                        onClick={() => {
                          row.run()
                          onClose()
                        }}
                      >
                        <span className="search-label">{row.label}</span>
                        <span className="muted small">{row.sub}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            ))
          )}
        </div>
      </div>
    </div>
  )
}
