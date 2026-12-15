import { useCallback, useEffect, useState } from 'react'
import type { Lesson } from '../../../shared/types'
import type { Track } from './Player'
import type { AppState, Channel, ChannelLessons, Settings, ToolState } from '../../../shared/types'
import { errorDetail } from '../lib/format'
import { arabicError, humanDuration, toArabicDigits } from '../lib/format'
import DownloadDialog, { type DownloadChoice } from './DownloadDialog'

interface Props {
  channels: Channel[]
  settings: Settings
  tools: ToolState
  onChannels: (channels: AppState['channels']) => void
  onSettings: (patch: Partial<Settings>) => Promise<void>
  onOpenSettings: () => void
  /** A channel chosen from search, opened straight away. */
  focusChannel?: string | null
  recent?: unknown
  onPlay: (track: Track) => void
}

function toArabic(value: number): string {
  return String(value)
    .split('')
    .map((d) => '٠١٢٣٤٥٦٧٨٩'[Number(d)])
    .join('')
}

/** Normalise a surah name so "Al-Baqara", "al baqara" and "البقرة" all match. */
function normalise(value: string): string {
  return value
    .toLowerCase()
    .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
    .replace(/[\u0622\u0623\u0625\u0671]/g, 'ا')
    .replace(/[-'’`]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

interface Placement {
  sura: number | null
  from: number | null
  to: number | null
}

/**
 * Where a lesson sits in the Quran, read from its own title.
 *
 * The Sheikh's tafsir titles carry the surah and the ayah range; that mapping
 * is what orders the list the way a student reads, and what the mushaf link
 * will use later. A title we cannot read stays unplaced rather than guessed.
 */
function placeOf(title: string, suras: Array<{ n: number; name: string; tname?: string }>): Placement {
  const text = normalise(title)
  const range = /(?:verses?|ayah|ayat|ايات|الايات|من الاية)\s*(\d+)(?:\s*(?:to|till|-|الى|إلى)\s*(\d+))?/.exec(text)
  for (const sura of suras) {
    const names = [normalise(sura.name), normalise(sura.tname ?? '')].filter((name) => name.length > 2)
    if (!names.some((name) => text.includes(name))) continue
    return {
      sura: sura.n,
      from: range ? Number(range[1]) : null,
      to: range ? Number(range[2] ?? range[1]) : null
    }
  }
  return { sura: null, from: null, to: null }
}

/** One select, because a lesson row has no room for a second screen. */
function AddToPlaylist({
  lesson,
  title,
  channel
}: {
  lesson: { videoId: string; durationSeconds: number | null }
  title: string
  channel: string
}): React.JSX.Element {
  const [lists, setLists] = useState<Array<{ id: string; name: string }>>([])
  const [done, setDone] = useState<string | null>(null)

  useEffect(() => {
    void window.sabil.playlists().then((next) => setLists((next as Array<{ id: string; name: string }>) ?? []))
  }, [])

  return (
    <select
      className="add-to-list"
      value=""
      title={done ?? 'أضف إلى قائمة'}
      onChange={(event) => {
        const value = event.target.value
        if (!value) return
        void (async () => {
          const id = value === '__new__'
            ? ((await window.sabil.playlistCreate('قائمة جديدة')) as { playlists: Array<{ id: string; name: string }> }).playlists[0]?.id
            : value
          if (!id) return
          await window.sabil.playlistAdd(id, {
            videoId: lesson.videoId,
            title,
            channel,
            durationSeconds: lesson.durationSeconds ?? 0
          })
          const next = (await window.sabil.playlists()) as Array<{ id: string; name: string }>
          setLists(next)
          setDone('اتضاف')
        })()
      }}
    >
      <option value="">{done ?? '+ قائمة'}</option>
      {lists.map((entry) => (
        <option key={entry.id} value={entry.id}>
          {entry.name}
        </option>
      ))}
      <option value="__new__">قائمة جديدة…</option>
    </select>
  )
}


/** «تفسير سورة البقرة — الآيات ١٩٠–١٩٥» -> the series name, then the range. */
function splitTitle(title: string): { name: string; detail: string } {
  const parts = title.split(/\s+[—–-]\s+/)
  if (parts.length < 2) return { name: title, detail: '' }
  const name = parts[0].trim()
  const detail = parts.slice(1).join(' — ').trim()
  return { name, detail }
}

export default function Lessons({
  channels,
  settings,
  tools,
  onChannels,
  onSettings,
  onOpenSettings,
  onPlay,
  focusChannel
}: Props): React.JSX.Element {
  const [selected, setSelected] = useState<string | null>(null)
  const [lessons, setLessons] = useState<ChannelLessons | null>(null)
  const [loading, setLoading] = useState(false)
  const [suras, setSuras] = useState<Array<{ n: number; name: string; tname?: string }>>([])
  const [query, setQuery] = useState('')
  const [places, setPlaces] = useState<Record<string, { seconds: number; durationSeconds: number | null }>>({})
  const [audioOnly, setAudioOnly] = useState(settings.audioOnly)
  const [adding, setAdding] = useState('')
  const [addError, setAddError] = useState<string | null>(null)
  const [busyAdd, setBusyAdd] = useState(false)
  const [downloading, setDownloading] = useState<{ url: string; title: string; scope: 'single' | 'playlist' } | null>(null)

  // Recitation channels belong with the mushaf, so they never appear here.
  const teaching = channels.filter((entry) => (entry.kind ?? 'lesson') === 'lesson')
  const channel = teaching.find((entry) => entry.id === selected) ?? null

  const load = useCallback(
    async (channelId: string, force = false) => {
      setLoading(true)
      try {
        const result = await window.sabil.lessons(channelId, force)
        setLessons(result)
      } catch (err) {
        setLessons({ channelId, lessons: [], fetchedAt: null, error: arabicError(String(err)) })
      } finally {
        setLoading(false)
      }
    },
    []
  )

  useEffect(() => {
    void window.sabil.positions().then((list) => {
      const map: Record<string, { seconds: number; durationSeconds: number | null }> = {}
      for (const item of list) map[item.videoId] = { seconds: item.seconds, durationSeconds: item.durationSeconds }
      setPlaces(map)
    })
  }, [selected])

  useEffect(() => {
    void window.sabil.mushafMeta().then((meta) => {
      setSuras((meta as { suras: Array<{ n: number; name: string; tname?: string }> }).suras)
    })
  }, [])

  // Open the first verified channel, so the tab is never blank.
  useEffect(() => {
    if (!focusChannel) return
    if (channels.some((entry) => entry.id === focusChannel)) setSelected(focusChannel)
  }, [focusChannel, channels])

  useEffect(() => {
    if (selected) return
    const first = teaching.find((entry) => entry.verified && entry.url)
    if (first) setSelected(first.id)
  }, [channels, selected])

  useEffect(() => {
    if (!selected) return
    setLessons(null)
    void load(selected)
  }, [selected, load])

  const addChannel = async (): Promise<void> => {
    const input = adding.trim()
    if (!input) return
    setBusyAdd(true)
    setAddError(null)
    try {
      const next = await window.sabil.addChannel(input)
      onChannels(next)
      setAdding('')
      const added = next[next.length - 1]
      if (added) setSelected(added.id)
    } catch (err) {
      setAddError(arabicError(String(err)))
    } finally {
      setBusyAdd(false)
    }
  }

  const removeChannel = async (id: string): Promise<void> => {
    const next = await window.sabil.removeChannel(id)
    onChannels(next)
    if (selected === id) {
      setSelected(null)
      setLessons(null)
    }
  }

  const startDownload = async (choice: DownloadChoice): Promise<void> => {
    if (!downloading) return
    await window.sabil.startDownload({
      url: downloading.url,
      title: downloading.title,
      scope: downloading.scope,
      quality: choice.quality,
      audioOnly: choice.audioOnly
    })
    setDownloading(null)
  }

  const needsTool = !tools.ytdlp.available

  /** Lessons placed in the Quran, ordered by surah then first ayah. */
  const rows = (() => {
    const list = (lessons?.lessons ?? []).filter((lesson) => {
      if (!query.trim()) return true
      const needle = normalise(query)
      return normalise(lesson.title).includes(needle) || normalise(arabicTitle(lesson))?.includes(needle)
    })
    const placed = list
      .map((lesson) => ({ lesson, place: placeOf(lesson.title, suras) }))
      .map((row) => ({
        ...row,
        title: arabicTitle(row.lesson),
        order: row.place.sura === null ? Number.MAX_SAFE_INTEGER : row.place.sura * 10000 + (row.place.from ?? 0)
      }))
      .sort((a, b) => a.order - b.order)
    const out: Array<{ kind: 'sura'; sura: number; name: string } | { kind: 'lesson'; lesson: Lesson; title: string }> = []
    let currentSura = -1
    for (const row of placed) {
      if (row.place.sura !== null && row.place.sura !== currentSura) {
        currentSura = row.place.sura
        out.push({ kind: 'sura', sura: currentSura, name: suras.find((item) => item.n === currentSura)?.name ?? '' })
      }
      out.push({ kind: 'lesson', lesson: row.lesson, title: row.title })
    }
    return out
  })()

  function arabicTitle(lesson: Lesson): string {
    const place = placeOf(lesson.title, suras)
    if (place.sura === null) return lesson.title
    const name = suras.find((item) => item.n === place.sura)?.name ?? ''
    if (place.from === null) return `تفسير سورة ${name}`
    const range = place.to && place.to !== place.from ? `${toArabic(place.from)}–${toArabic(place.to)}` : toArabic(place.from)
    return `تفسير سورة ${name} — الآيات ${range}`
  }

  /** Where he stopped in a lesson, or that he finished it. */
  const progressOf = (videoId: string): string | null => {
    const place = places[videoId]
    if (!place || place.seconds < 5) return null
    const total = place.durationSeconds
    if (total && place.seconds >= total - 20) return 'خلصت'
    const minutes = Math.floor(place.seconds / 60)
    const seconds = String(place.seconds % 60).padStart(2, '0')
    return `وقفت عند ${toArabicDigits(`${minutes}:${seconds}`)}`
  }

  const play = (lesson: Lesson, title: string): void => {
    onPlay({
      videoId: lesson.videoId,
      title,
      channel: channel?.name ?? null,
      durationSeconds: lesson.durationSeconds,
      kind: settings.audioOnly ? 'audio' : 'video'
    })
  }

  return (
    <section className="page lessons">
      <header className="page-head">
        <div>
          <h1 className="display">دروس</h1>
          <p className="muted">آخر ما نزل من القنوات، والتشغيل من يوتيوب نفسه.</p>
        </div>
        <div className="row">
          <input
            className="input"
            placeholder="الصق رابط قناة أو @اسم"
            value={adding}
            onChange={(event) => setAdding(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') void addChannel()
            }}
          />
          <button type="button" className="ghost-button" disabled={busyAdd} onClick={() => void addChannel()}>
            {busyAdd ? 'بيضيف…' : 'أضف قناة'}
          </button>
        </div>
      </header>

      {addError ? <p className="notice error">{addError}</p> : null}

      {needsTool ? (
        <p className="notice">
          التنزيل مش جاهز على الجهاز ده لسه، فمش هيقدر يجيب قايمة الدروس.{' '}
          <button type="button" className="link" onClick={onOpenSettings}>
            جهّزه من الإعدادات
          </button>
        </p>
      ) : null}

      <div className="lessons-body">
        <ul className="channel-list">
          {teaching.map((entry) => (
            <li key={entry.id}>
              <button
                type="button"
                className={`channel${selected === entry.id ? ' active' : ''}${entry.verified ? '' : ' pending'}`}
                onClick={() => setSelected(entry.id)}
              >
                <span className="channel-name">{entry.name}</span>
                <span className="channel-state">{entry.verified ? 'قناة رسمية' : 'مش متأكدين إنها قناته'}</span>
              </button>
              {entry.id.startsWith('seed-') ? null : (
                <button type="button" className="remove" title="شيل القناة" onClick={() => void removeChannel(entry.id)}>
                  ×
                </button>
              )}
            </li>
          ))}
        </ul>

        <div className="lesson-pane">
          {!channel ? (
            <div className="pad">
              <p className="muted">
                {channels.some((entry) => entry.verified)
                  ? 'اختار قناة من اليمين.'
                  : 'مفيش قناة متحقق منها لسه. القايمة اللي على اليمين أسماء مطلوبة وبتتحقق واحدة واحدة، ومش بنعرض ولا بنشغّل حاجة باسم شيخ قبل ما نتأكد إنها قناته الرسمية.'}
              </p>
            </div>
          ) : !channel.verified || !channel.url ? (
            <div className="pad">
              <p className="muted">
                {channel.name}: القناة لسه بتتحقق. مش هنعرض ولا نشغّل حاجة باسمها قبل ما نتأكد إنها قناته الرسمية.
              </p>
              {channel.note ? <p className="muted small">{channel.note}</p> : null}
            </div>
          ) : (
            <>
              <div className="lesson-pane-head">
                <h2 className="card-title">
                  {channel.name}
                  {channel.verified ? <span className="badge verified" title={channel.note ?? ''}>موثّقة</span> : null}
                </h2>
                {channel.sourceName ? <span className="muted small channel-source">{channel.sourceName}</span> : null}
                <button
                  type="button"
                  className="ghost-button small"
                  onClick={() => void load(channel.id, true)}
                  disabled={loading}
                  title="يجيب آخر الدروس من القناة"
                >
                  {loading ? 'بيجيب…' : 'تحديث القائمة'}
                </button>
              </div>

              <div className="lesson-search">
                <input
                  className="input"
                  value={query}
                  placeholder="دوّر في دروس القناة"
                  onChange={(event) => setQuery(event.target.value)}
                />
              </div>

              {lessons?.error ? (
                <div className="notice error">
                  <p>{arabicError(lessons.error)}</p>
                  <details>
                    <summary>التفاصيل</summary>
                    <pre className="tech-block">{errorDetail(lessons.error)}</pre>
                  </details>
                </div>
              ) : null}

              <ul className="lesson-list">
                {rows.map((row) =>
                  row.kind === 'sura' ? (
                    <li key={`h-${row.sura}`} className="lesson-group">
                      سورة {row.name}
                    </li>
                  ) : (
                    <li key={row.lesson.videoId}>
                      <span className="thumb">
                        <img
                          src={`https://i.ytimg.com/vi/${row.lesson.videoId}/mqdefault.jpg`}
                          alt=""
                          loading="lazy"
                          onError={(event) => {
                            event.currentTarget.style.display = 'none'
                          }}
                        />
                      </span>
                      <div className="lesson-text">
                        <button type="button" className="lesson-title" onClick={() => play(row.lesson, row.title)}>
                          {splitTitle(row.title).name}
                        </button>
                        <span className="lesson-meta">
                          {splitTitle(row.title).detail ? (
                            <span className="lesson-range">{splitTitle(row.title).detail}</span>
                          ) : null}
                          <span className="muted small">{humanDuration(row.lesson.durationSeconds)}</span>
                          {progressOf(row.lesson.videoId) ? (
                            <span className="progress-label">{progressOf(row.lesson.videoId)}</span>
                          ) : null}
                        </span>
                      </div>
                      <div className="lesson-actions">
                        <button type="button" className="primary small" onClick={() => play(row.lesson, row.title)}>
                          شغّل
                        </button>
                        <AddToPlaylist lesson={row.lesson} title={row.title} channel={channel?.name ?? ''} />
                      </div>
                    </li>
                  )
                )}
              </ul>

              <ul className="lesson-list legacy" hidden>
                {(lessons?.lessons ?? []).map((lesson) => (
                  <li key={lesson.videoId}>
                    {/* A missing thumbnail is a quiet blank tile, not a broken image. */}
                    <span className="thumb">
                      <img
                        src={`https://i.ytimg.com/vi/${lesson.videoId}/mqdefault.jpg`}
                        alt=""
                        loading="lazy"
                        onError={(event) => {
                          event.currentTarget.style.display = 'none'
                        }}
                      />
                    </span>
                    <div className="lesson-text">
                      <button
                        type="button"
                        className="lesson-title"
                        onClick={() =>
                          onPlay({
                            videoId: lesson.videoId,
                            title: lesson.title,
                            channel: channel.name,
                            durationSeconds: lesson.durationSeconds,
                            kind: settings.audioOnly ? 'audio' : 'video'
                          })
                        }
                      >
                        {splitTitle(lesson.title).name}
                      </button>
                      <span className="lesson-meta">
                        {splitTitle(lesson.title).detail ? (
                          <span className="lesson-range">{splitTitle(lesson.title).detail}</span>
                        ) : null}
                        <span className="muted small">{humanDuration(lesson.durationSeconds)}</span>
                      </span>
                    </div>
                    <div className="lesson-actions">
                      <button
                        type="button"
                        className="ghost-button small"
                        onClick={() =>
                          onPlay({
                            videoId: lesson.videoId,
                            title: lesson.title,
                            channel: channel.name,
                            durationSeconds: lesson.durationSeconds,
                            kind: settings.audioOnly ? 'audio' : 'video'
                          })
                        }
                      >
                        شغّل
                      </button>
                      <button
                        type="button"
                        className="ghost-button small"
                        onClick={() => setDownloading({ url: lesson.url, title: lesson.title, scope: 'single' })}
                      >
                        نزّل
                      </button>
                    </div>
                  </li>
                ))}
              </ul>

              {lessons && lessons.lessons.length === 0 && !loading && !lessons.error ? (
                <p className="muted pad">مفيش دروس ظاهرة في القناة دي.</p>
              ) : null}

              <div className="row end">
                <button
                  type="button"
                  className="ghost-button"
                  onClick={() => setDownloading({ url: channel.url, title: `${channel.name} — القناة كلها`, scope: 'playlist' })}
                >
                  نزّل القناة كلها
                </button>
              </div>
            </>
          )}
        </div>
      </div>

      {downloading ? (
        <DownloadDialog
          title={downloading.title}
          scope={downloading.scope}
          settings={settings}
          onCancel={() => setDownloading(null)}
          onStart={startDownload}
        />
      ) : null}
    </section>
  )
}
