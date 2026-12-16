import { useEffect, useMemo, useState } from 'react'
import { normaliseArabic } from '@core/src/shared/arabic'
import {
  buildDirectory,
  curatedShelves,
  isYouTubeUrl,
  seriesAsChannel,
  type DirectoryPerson,
  type DirectorySource
} from '@core/src/shared/directory'
import { count, humanDuration } from '@core/src/shared/numerals'
import type { PlaylistItem } from '@core/src/shared/playlists'
import type { Channel, Lesson, SeriesEntry } from '@core/src/shared/types'
import seriesContent from '@core/src/shared/content/series.json'
import { Num } from '@core/src/renderer/src/components/Num'
import Thumb from '@core/src/renderer/src/components/Thumb'
import { downloadTrack, isDownloaded } from '../downloads'
import type { Track } from '../player/types'

interface Props {
  channels: Channel[]
  favIds: Set<string>
  onChannelsChange: (next: Channel[]) => void
  onToggleFavorite: (item: PlaylistItem) => void
  onPlay: (tracks: Track[], at: number) => void
}

type ViewMode = 'people' | 'shelves' | 'mine'

const ALL_SERIES = ((seriesContent as { series?: SeriesEntry[] }).series ?? []).filter((s) =>
  Boolean(s.playlistId || s.rssUrl || s.archiveId)
)

function sourceCountLabel(n: number): React.JSX.Element {
  if (n === 1) return <>مصدر واحد</>
  if (n === 2) return <>مصدران</>
  return (
    <>
      <Num>{count(n, true)}</Num> {n <= 10 ? 'مصادر' : 'مصدر'}
    </>
  )
}

function isRssChannel(ch: Channel | null): boolean {
  return Boolean(ch?.url && !isYouTubeUrl(ch.url))
}

/**
 * بودكاست (المشايخ والعلماء + البودكاست الدينية + قوائم متنوعة + قنواتك) على أندرويد.
 *
 * قائمة رأسية نظيفة بتجمع كل قنوات وسلاسل كل شيخ في مكان واحد (مثلاً أمجد سمير).
 */
export default function Lessons({
  channels,
  favIds,
  onChannelsChange,
  onToggleFavorite,
  onPlay
}: Props): React.JSX.Element {
  const lessonChannels = useMemo(() => channels.filter((c) => c.kind !== 'recitation'), [channels])
  const userChannels = useMemo(() => lessonChannels.filter((c) => c.userAdded), [lessonChannels])
  const directory = useMemo(() => buildDirectory(lessonChannels, ALL_SERIES), [lessonChannels])
  const shelves = useMemo(() => curatedShelves(ALL_SERIES, 10), [])

  const [view, setView] = useState<ViewMode>('people')
  const [search, setSearch] = useState('')
  const [openPerson, setOpenPerson] = useState<DirectoryPerson | null>(null)
  const [activeSource, setActiveSource] = useState<Channel | null>(null)
  const [lessons, setLessons] = useState<Lesson[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [adding, setAdding] = useState('')
  const [addError, setAddError] = useState<string | null>(null)
  const [dlFeedback, setDlFeedback] = useState<Record<string, string>>({})

  const filteredDirectory = useMemo(() => {
    const q = normaliseArabic(search.trim())
    if (!q) return directory
    const hit = (p: DirectoryPerson): boolean =>
      normaliseArabic(p.name).includes(q) || p.sources.some((s) => normaliseArabic(s.title).includes(q))
    return {
      people: directory.people.filter(hit),
      podcasts: directory.podcasts.filter(hit)
    }
  }, [directory, search])

  const loadSource = async (source: Channel, force = false): Promise<void> => {
    setLoading(true)
    setError(null)
    try {
      const res = (await window.sabil.lessons(source.id, force)) as { lessons: Lesson[]; error: string | null }
      setLessons(res.lessons ?? [])
      setError(res.error)
    } catch (err) {
      setLessons([])
      setError(err instanceof Error ? err.message : 'مش قادرين نجيب الحلقات دلوقتي.')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    if (activeSource) {
      setLessons([])
      void loadSource(activeSource)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeSource?.id])

  const openPersonHub = (person: DirectoryPerson): void => {
    setOpenPerson(person)
    if (person.sources[0]) setActiveSource(person.sources[0].channel)
  }

  const openStandaloneSource = (source: Channel): void => {
    setOpenPerson(null)
    setActiveSource(source)
  }

  const addChannel = async (): Promise<void> => {
    if (!adding.trim()) return
    setAddError(null)
    try {
      const next = (await window.sabil.addChannel(adding.trim())) as Channel[]
      onChannelsChange(next)
      const created = next[next.length - 1]
      setAdding('')
      if (created) openStandaloneSource(created)
    } catch (err) {
      setAddError(err instanceof Error ? err.message : 'مقدرناش نضيف الرابط ده.')
    }
  }

  const removeChannel = async (id: string): Promise<void> => {
    const next = (await window.sabil.removeChannel(id)) as Channel[]
    onChannelsChange(next)
    if (activeSource?.id === id) setActiveSource(null)
  }

  const playFrom = (idx: number): void => {
    if (!activeSource || lessons.length === 0) return
    const ownerName = openPerson?.name || activeSource.person || activeSource.name
    const tracks: Track[] = lessons.map((lesson) =>
      lesson.audioUrl
        ? {
            kind: 'audio',
            id: lesson.videoId,
            url: lesson.audioUrl,
            title: lesson.title,
            subtitle: ownerName,
            durationSeconds: lesson.durationSeconds
          }
        : {
            kind: 'video',
            id: lesson.videoId,
            videoId: lesson.videoId,
            title: lesson.title,
            subtitle: ownerName,
            durationSeconds: lesson.durationSeconds
          }
    )
    onPlay(tracks, idx)
  }

  const renderPersonRow = (person: DirectoryPerson): React.JSX.Element => {
    const hasAudio = person.sources.some((s) => s.type === 'series' && Boolean(s.series.rssUrl || s.series.archiveId))
    const cover = person.sources.find((s) => s.type === 'series' && (s.series.firstVideoId || s.series.playlistId))
    const firstVideoId = cover?.type === 'series' ? cover.series.firstVideoId : null
    const firstPlaylistId = cover?.type === 'series' ? cover.series.playlistId : null
    return (
      <li key={person.key} className="m-dir-item">
        <button type="button" className="m-dir-btn" onClick={() => openPersonHub(person)}>
          <Thumb videoId={firstVideoId} playlistId={firstPlaylistId} title={person.name} subtitle={person.name} size="cover" />
          <span className="m-dir-text">
            <span className="m-dir-name">{person.name}</span>
            <span className="m-dir-meta">
              {sourceCountLabel(person.sources.length)}
              {hasAudio ? ' · صوت مباشر' : ''}
            </span>
          </span>
          <span className="m-dir-arrow" aria-hidden="true">
            ‹
          </span>
        </button>
      </li>
    )
  }

  // Drill-down detail view for a selected Person OR standalone Series/Channel
  if (activeSource) {
    const isRss = isRssChannel(activeSource)
    const ownerLabel = openPerson?.name || activeSource.person || activeSource.name
    const plMatch = /[?&]list=([\w-]{10,})/.exec(activeSource.url)?.[1]

    return (
      <section className="page">
        <div className="m-detail-top">
          <button
            type="button"
            className="ghost-button small"
            onClick={() => {
              setActiveSource(null)
              setOpenPerson(null)
              setLessons([])
              setError(null)
            }}
          >
            → رجوع
          </button>
          <span className="m-detail-crumb">{openPerson ? openPerson.name : activeSource.name}</span>
        </div>

        {openPerson && openPerson.sources.length > 1 ? (
          <article className="card" style={{ padding: '12px 14px' }}>
            <div className="m-dir-group-head" style={{ marginTop: 0 }}>
              <span>كل سلاسل وقنوات {openPerson.name}</span>
              <span className="muted small">{sourceCountLabel(openPerson.sources.length)}</span>
            </div>
            <ul className="m-source-list">
              {openPerson.sources.map((src: DirectorySource) => {
                const active = activeSource.id === src.channel.id
                const srcRss = isRssChannel(src.channel)
                return (
                  <li key={src.key}>
                    <button
                      type="button"
                      className={`m-source-row${active ? ' active' : ''}`}
                      onClick={() => setActiveSource(src.channel)}
                    >
                      <span className="m-source-row-title">
                        {src.type === 'channel' ? src.title : src.title}
                      </span>
                      <span className="m-source-row-badge">
                        {srcRss ? (
                          'صوت مباشر'
                        ) : src.type === 'series' ? (
                          <>
                            <Num>{count(src.series.episodes, true)}</Num> حلقة
                          </>
                        ) : (
                          'قناة'
                        )}
                      </span>
                    </button>
                  </li>
                )
              })}
            </ul>
          </article>
        ) : null}

        <article className="card">
          <div className="m-card-head-row">
            <div>
              <h2 className="card-title" style={{ margin: 0 }}>
                {activeSource.name}
              </h2>
              <p className="muted small" style={{ margin: '2px 0 0' }}>
                {isRss ? 'بودكاست صوتي مباشر · شغّال والشاشة مقفولة وقابل للتنزيل' : (activeSource.note || ownerLabel)}
              </p>
            </div>
            <div className="row">
              {plMatch ? (
                <button
                  type="button"
                  className="primary small"
                  onClick={() =>
                    onPlay(
                      lessons.length > 0
                        ? lessons.map((l) => ({
                            kind: 'video',
                            id: l.videoId,
                            videoId: l.videoId,
                            playlistId: plMatch,
                            title: l.title,
                            subtitle: ownerLabel,
                            durationSeconds: l.durationSeconds
                          }))
                        : [
                            {
                              kind: 'video',
                              id: `pl:${plMatch}`,
                              videoId: `pl:${plMatch}`,
                              playlistId: plMatch,
                              title: activeSource.name,
                              subtitle: ownerLabel
                            }
                          ],
                      0
                    )
                  }
                >
                  شغّل الكل
                </button>
              ) : isRss && lessons.length > 0 ? (
                <button type="button" className="primary small" onClick={() => playFrom(0)}>
                  اسمع الكل
                </button>
              ) : null}
              <button
                type="button"
                className="ghost-button small"
                onClick={() => void loadSource(activeSource, true)}
                disabled={loading}
              >
                {loading ? 'بيحدّث…' : 'تحديث'}
              </button>
              {activeSource.userAdded ? (
                <button type="button" className="ghost-button small" onClick={() => void removeChannel(activeSource.id)}>
                  حذف
                </button>
              ) : null}
            </div>
          </div>

          {error ? (
            <p className="notice error" style={{ marginTop: 10 }}>
              {error}
            </p>
          ) : null}
          {loading && lessons.length === 0 ? <p className="muted small">بنجيب الحلقات…</p> : null}

          <ul className="m-lesson-rows">
            {lessons.map((lesson, idx) => {
              const dlTrack: Track | null = lesson.audioUrl
                ? {
                    kind: 'audio',
                    id: lesson.videoId,
                    url: lesson.audioUrl,
                    title: lesson.title,
                    subtitle: ownerLabel,
                    durationSeconds: lesson.durationSeconds
                  }
                : null
              const alreadySaved = dlTrack ? isDownloaded(dlTrack) : false
              return (
                <li key={lesson.videoId}>
                  <button type="button" className="m-lesson-row-btn" onClick={() => playFrom(idx)}>
                    <Thumb
                      videoId={lesson.videoId.startsWith('rss:') ? null : lesson.videoId}
                      title={lesson.title}
                      subtitle={ownerLabel}
                      size="sm"
                    />
                    <span className="m-lesson-row-text">
                      <span className="m-lesson-row-title">{lesson.title}</span>
                      <span className="muted small">
                        {lesson.durationSeconds ? <Num>{humanDuration(lesson.durationSeconds)}</Num> : null}
                        {lesson.audioUrl ? (lesson.durationSeconds ? ' · صوت مباشر' : 'صوت مباشر') : null}
                      </span>
                    </span>
                  </button>
                  {dlTrack ? (
                    alreadySaved ? (
                      <span className="muted small">محفوظ</span>
                    ) : (
                      <button
                        type="button"
                        className="ghost-button small"
                        onClick={() => {
                          downloadTrack(dlTrack)
                          setDlFeedback((prev) => ({ ...prev, [lesson.videoId]: 'بينزّل…' }))
                        }}
                      >
                        {dlFeedback[lesson.videoId] ?? 'نزّل'}
                      </button>
                    )
                  ) : null}
                  <button
                    type="button"
                    className={`star-btn${favIds.has(lesson.videoId) ? ' active' : ''}`}
                    aria-label={favIds.has(lesson.videoId) ? 'شيل من المفضلة' : 'أضف للمفضلة'}
                    onClick={() =>
                      onToggleFavorite({
                        videoId: lesson.videoId,
                        title: lesson.title,
                        channel: ownerLabel,
                        durationSeconds: lesson.durationSeconds ?? 0,
                        audioUrl: lesson.audioUrl ?? null
                      })
                    }
                  >
                    {favIds.has(lesson.videoId) ? '★' : '☆'}
                  </button>
                </li>
              )
            })}
          </ul>
        </article>
      </section>
    )
  }

  return (
    <section className="page">
      <header className="page-head">
        <div>
          <h1 className="display">بودكاست</h1>
          <p className="muted">المشايخ والبودكاست والقوائم المتنوعة — كل شيخ مجمّع في مكان واحد.</p>
        </div>
      </header>

      <div className="m-subtabs" role="tablist">
        <button
          type="button"
          role="tab"
          aria-selected={view === 'people'}
          className={`chip${view === 'people' ? ' active' : ''}`}
          onClick={() => setView('people')}
        >
          المشايخ والبودكاست
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={view === 'shelves'}
          className={`chip${view === 'shelves' ? ' active' : ''}`}
          onClick={() => setView('shelves')}
        >
          قوائم متنوعة
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={view === 'mine'}
          className={`chip${view === 'mine' ? ' active' : ''}`}
          onClick={() => setView('mine')}
        >
          قنواتك
          {userChannels.length > 0 ? (
            <span className="chip-count">
              <Num>{count(userChannels.length, true)}</Num>
            </span>
          ) : null}
        </button>
      </div>

      {view === 'people' ? (
        <>
          <input
            className="input"
            style={{ width: '100%' }}
            value={search}
            placeholder="ابحث عن شيخ أو بودكاست أو سلسلة…"
            onChange={(e) => setSearch(e.target.value)}
          />

          {filteredDirectory.people.length > 0 ? (
            <article className="card" style={{ padding: '12px 14px' }}>
              <div className="m-dir-group-head" style={{ marginTop: 0 }}>
                <span>المشايخ والعلماء</span>
                <span className="muted small">
                  <Num>{count(filteredDirectory.people.length, true)}</Num>
                </span>
              </div>
              <ul className="m-dir-list">{filteredDirectory.people.map(renderPersonRow)}</ul>
            </article>
          ) : null}

          {filteredDirectory.podcasts.length > 0 ? (
            <article className="card" style={{ padding: '12px 14px' }}>
              <div className="m-dir-group-head" style={{ marginTop: 0 }}>
                <span>البودكاست الدينية</span>
                <span className="muted small">
                  <Num>{count(filteredDirectory.podcasts.length, true)}</Num>
                </span>
              </div>
              <ul className="m-dir-list">{filteredDirectory.podcasts.map(renderPersonRow)}</ul>
            </article>
          ) : null}

          {filteredDirectory.people.length === 0 && filteredDirectory.podcasts.length === 0 ? (
            <p className="muted small">ملقيناش نتائج للاسم ده.</p>
          ) : null}
        </>
      ) : null}

      {view === 'shelves' ? (
        <div className="m-shelves">
          {shelves.map((shelf) => (
            <article key={shelf.id} className="card" style={{ padding: '14px' }}>
              <h2 className="card-title" style={{ margin: 0 }}>
                {shelf.title}
              </h2>
              <p className="muted small" style={{ margin: '2px 0 10px' }}>
                {shelf.subtitle}
              </p>
              <ul className="m-dir-list">
                {shelf.items.map((item) => (
                  <li key={`${shelf.id}-${item.playlistId ?? item.rssUrl ?? item.title}`} className="m-dir-item">
                    <button type="button" className="m-dir-btn" onClick={() => openStandaloneSource(seriesAsChannel(item))}>
                      <Thumb
                        videoId={item.firstVideoId}
                        playlistId={item.playlistId}
                        title={item.title}
                        subtitle={item.author}
                        size="sm"
                      />
                      <span className="m-dir-text">
                        <span className="m-dir-name">{item.title}</span>
                        <span className="m-dir-meta">
                          {item.author}
                          {item.rssUrl ? ' · صوت مباشر' : ''}
                        </span>
                      </span>
                      <span className="m-dir-arrow" aria-hidden="true">
                        ‹
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </article>
          ))}
        </div>
      ) : null}

      {view === 'mine' ? (
        <article className="card">
          <h2 className="card-title">أضف قناة أو قائمة تشغيل</h2>
          <p className="muted small" style={{ marginTop: 0 }}>
            الصق أي رابط قناة يوتيوب أو رابط قائمة تشغيل أو رابط بودكاست صوتي مباشر.
          </p>
          <div className="m-channel-add">
            <input
              className="input"
              value={adding}
              placeholder="رابط قناة أو قائمة يوتيوب أو بودكاست"
              onChange={(e) => setAdding(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') void addChannel()
              }}
            />
            <button type="button" className="primary small" onClick={() => void addChannel()}>
              أضف
            </button>
          </div>
          {addError ? (
            <p className="notice error" style={{ marginTop: 8 }}>
              {addError}
            </p>
          ) : null}

          {userChannels.length === 0 ? (
            <p className="muted small" style={{ marginTop: 12 }}>
              لسه ما ضفتش روابط بنفسك.
            </p>
          ) : (
            <ul className="m-dir-list" style={{ marginTop: 10 }}>
              {userChannels.map((ch) => (
                <li key={ch.id} className="m-dir-item">
                  <button type="button" className="m-dir-btn" onClick={() => openStandaloneSource(ch)}>
                    <span className="m-dir-text">
                      <span className="m-dir-name">{ch.name}</span>
                      <span className="m-dir-meta">{ch.note ?? 'أضفتها بنفسك'}</span>
                    </span>
                    <span className="m-dir-arrow" aria-hidden="true">
                      ‹
                    </span>
                  </button>
                  <button type="button" className="ghost-button small" onClick={() => void removeChannel(ch.id)}>
                    حذف
                  </button>
                </li>
              ))}
            </ul>
          )}
        </article>
      ) : null}
    </section>
  )
}
