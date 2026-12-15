import { useEffect, useState } from 'react'
import type { PlaylistItem } from '@core/src/shared/playlists'
import type { Channel, Lesson } from '@core/src/shared/types'
import { humanDuration } from '@core/src/shared/numerals'
import { Num } from '@core/src/renderer/src/components/Num'
import Thumb from '@core/src/renderer/src/components/Thumb'
import type { Track } from '../player/types'

interface Props {
  channels: Channel[]
  favIds: Set<string>
  onChannelsChange: (next: Channel[]) => void
  onToggleFavorite: (item: PlaylistItem) => void
  onPlay: (tracks: Track[], at: number) => void
}

/**
 * دروس (قنوات المشايخ الرسمية + قنواتك المضافة) على الموبايل.
 */
export default function Lessons({
  channels,
  favIds,
  onChannelsChange,
  onToggleFavorite,
  onPlay
}: Props): React.JSX.Element {
  const lessonChannels = channels.filter((c) => c.kind !== 'recitation')
  const [selectedId, setSelectedId] = useState<string>(lessonChannels[0]?.id ?? '')
  const [lessons, setLessons] = useState<Lesson[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [adding, setAdding] = useState('')
  const [addError, setAddError] = useState<string | null>(null)

  const active = lessonChannels.find((c) => c.id === selectedId) ?? lessonChannels[0] ?? null

  const load = async (channelId: string, force = false): Promise<void> => {
    if (!channelId) return
    setLoading(true)
    setError(null)
    try {
      const res = (await window.sabil.lessons(channelId, force)) as { lessons: Lesson[]; error: string | null }
      setLessons(res.lessons ?? [])
      setError(res.error)
    } catch (err) {
      setLessons([])
      setError(err instanceof Error ? err.message : 'مش قادرين نجيب الدروس دلوقتي.')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    if (active) void load(active.id)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active?.id])

  const addChannel = async (): Promise<void> => {
    if (!adding.trim()) return
    setAddError(null)
    try {
      const next = (await window.sabil.addChannel(adding.trim())) as Channel[]
      onChannelsChange(next)
      const created = next[next.length - 1]
      if (created) setSelectedId(created.id)
      setAdding('')
    } catch (err) {
      setAddError(err instanceof Error ? err.message : 'مقدرناش نضيف القناة.')
    }
  }

  const removeChannel = async (id: string): Promise<void> => {
    const next = (await window.sabil.removeChannel(id)) as Channel[]
    onChannelsChange(next)
    if (selectedId === id) setSelectedId(next[0]?.id ?? '')
  }

  const playFrom = (idx: number): void => {
    if (!active || lessons.length === 0) return
    const tracks: Track[] = lessons.map((lesson) => ({
      kind: 'video',
      id: lesson.videoId,
      videoId: lesson.videoId,
      title: lesson.title,
      subtitle: active.name,
      durationSeconds: lesson.durationSeconds
    }))
    onPlay(tracks, idx)
  }

  return (
    <section className="page">
      <header className="page-head">
        <div>
          <h1 className="display">دروس</h1>
          <p className="muted">قنوات المشايخ الرسمية، وكل درس بيشتغل جوّه التطبيق.</p>
        </div>
      </header>

      <div className="m-channel-add">
        <input
          className="input"
          value={adding}
          placeholder="أضف رابط قناة أو قائمة يوتيوب"
          onChange={(e) => setAdding(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') void addChannel()
          }}
        />
        <button type="button" className="primary small" onClick={() => void addChannel()}>
          أضف
        </button>
      </div>
      {addError ? <p className="notice error">{addError}</p> : null}

      <div className="m-channel-chips">
        {lessonChannels.map((ch) => (
          <button
            key={ch.id}
            type="button"
            className={`chip${active?.id === ch.id ? ' active' : ''}`}
            onClick={() => setSelectedId(ch.id)}
          >
            {ch.name}
          </button>
        ))}
      </div>

      {active ? (
        <article className="card">
          <div className="m-card-head-row">
            <div>
              <h2 className="card-title" style={{ margin: 0 }}>
                {active.name}
              </h2>
              {active.note ? <p className="muted small" style={{ margin: '2px 0 0' }}>{active.note}</p> : null}
            </div>
            <div className="row">
              {(() => {
                const pl = /[?&]list=([\w-]{10,})/.exec(active.url)?.[1]
                return pl ? (
                  <button
                    type="button"
                    className="primary small"
                    onClick={() =>
                      onPlay(
                        [
                          {
                            kind: 'video',
                            id: `pl:${pl}`,
                            videoId: `pl:${pl}`,
                            playlistId: pl,
                            title: active.name,
                            subtitle: active.note || active.name
                          }
                        ],
                        0
                      )
                    }
                  >
                    شغّل القائمة
                  </button>
                ) : null
              })()}
              <button type="button" className="ghost-button small" onClick={() => void load(active.id, true)} disabled={loading}>
                {loading ? 'بيحدّث…' : 'تحديث'}
              </button>
              {active.userAdded ? (
                <button type="button" className="ghost-button small" onClick={() => void removeChannel(active.id)}>
                  حذف
                </button>
              ) : null}
            </div>
          </div>

          {error ? <p className="notice error" style={{ marginTop: 10 }}>{error}</p> : null}
          {loading && lessons.length === 0 ? <p className="muted small">بنجيب الدروس…</p> : null}

          <ul className="m-lesson-rows">
            {lessons.map((lesson, idx) => (
              <li key={lesson.videoId}>
                <button type="button" className="m-lesson-row-btn" onClick={() => playFrom(idx)}>
                  <Thumb videoId={lesson.videoId} title={lesson.title} subtitle={active.name} size="sm" />
                  <span className="m-lesson-row-text">
                    <span className="m-lesson-row-title">{lesson.title}</span>
                    {lesson.durationSeconds ? (
                      <span className="muted small">
                        <Num>{humanDuration(lesson.durationSeconds)}</Num>
                      </span>
                    ) : null}
                  </span>
                </button>
                <button
                  type="button"
                  className={`star-btn${favIds.has(lesson.videoId) ? ' active' : ''}`}
                  aria-label={favIds.has(lesson.videoId) ? 'شيل من المفضلة' : 'أضف للمفضلة'}
                  onClick={() =>
                    onToggleFavorite({
                      videoId: lesson.videoId,
                      title: lesson.title,
                      channel: active.name,
                      durationSeconds: lesson.durationSeconds ?? 0
                    })
                  }
                >
                  {favIds.has(lesson.videoId) ? '★' : '☆'}
                </button>
              </li>
            ))}
          </ul>
        </article>
      ) : null}
    </section>
  )
}
