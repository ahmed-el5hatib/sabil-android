import { useCallback, useEffect, useState } from 'react'
import type { AppState, Channel, ChannelLessons, Settings, ToolState } from '../../../shared/types'
import { errorDetail } from '../lib/format'
import { arabicError, humanDuration } from '../lib/format'
import DownloadDialog, { type DownloadChoice } from './DownloadDialog'

interface Props {
  channels: Channel[]
  settings: Settings
  tools: ToolState
  onChannels: (channels: AppState['channels']) => void
  onSettings: (patch: Partial<Settings>) => Promise<void>
  onOpenSettings: () => void
}

export default function Lessons({ channels, settings, tools, onChannels, onSettings, onOpenSettings }: Props): React.JSX.Element {
  const [selected, setSelected] = useState<string | null>(null)
  const [lessons, setLessons] = useState<ChannelLessons | null>(null)
  const [loading, setLoading] = useState(false)
  const [playing, setPlaying] = useState<{ videoId: string; title: string } | null>(null)
  const [audioOnly, setAudioOnly] = useState(settings.audioOnly)
  const [adding, setAdding] = useState('')
  const [addError, setAddError] = useState<string | null>(null)
  const [busyAdd, setBusyAdd] = useState(false)
  const [downloading, setDownloading] = useState<{ url: string; title: string; scope: 'single' | 'playlist' } | null>(null)

  const channel = channels.find((entry) => entry.id === selected) ?? null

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

  // Open the first verified channel, so the tab is never blank.
  useEffect(() => {
    if (selected) return
    const first = channels.find((entry) => entry.verified && entry.url)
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
          {channels.map((entry) => (
            <li key={entry.id}>
              <button
                type="button"
                className={`channel${selected === entry.id ? ' active' : ''}${entry.verified ? '' : ' pending'}`}
                onClick={() => setSelected(entry.id)}
              >
                <span className="channel-name">{entry.name}</span>
                <span className="channel-state">{entry.verified ? 'قناة رسمية' : 'لسه بيتحقق'}</span>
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
                <h2 className="card-title">{channel.name}</h2>
                <button type="button" className="link" onClick={() => void load(channel.id, true)} disabled={loading}>
                  {loading ? 'بيجيب…' : 'حدّث'}
                </button>
              </div>

              {channel.note ? <p className="muted small lesson-note">{channel.note}</p> : null}

              {lessons?.error ? (
                <div className="notice error">
                  <p>{arabicError(lessons.error)}</p>
                  <details>
                    <summary>التفاصيل</summary>
                    <pre className="tech-block">{errorDetail(lessons.error)}</pre>
                  </details>
                </div>
              ) : null}

              {playing ? (
                <div className={`player${audioOnly ? ' audio-only' : ''}`}>
                  <div className="player-frame">
                    <iframe
                      key={playing.videoId}
                      title={playing.title}
                      src={`https://www.youtube.com/embed/${playing.videoId}?rel=0&modestbranding=1&playsinline=1`}
                      allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                      allowFullScreen
                    />
                    {audioOnly ? <div className="player-mask">صوت بس</div> : null}
                  </div>
                  <div className="player-bar">
                    <span className="player-title">{playing.title}</span>
                    <label className="toggle">
                      <input
                        type="checkbox"
                        checked={audioOnly}
                        onChange={(event) => {
                          setAudioOnly(event.target.checked)
                          void onSettings({ audioOnly: event.target.checked })
                        }}
                      />
                      صوت بس
                    </label>
                  </div>
                  <p className="muted small">
                    «صوت بس» بيخلي الفيديو مخفي والصوت شغال. الاختيار ده لسه مفتوح، وممكن تقفله من هنا.
                  </p>
                </div>
              ) : null}

              <ul className="lesson-list">
                {(lessons?.lessons ?? []).map((lesson) => (
                  <li key={lesson.videoId}>
                    <img
                      className="thumb"
                      src={`https://i.ytimg.com/vi/${lesson.videoId}/mqdefault.jpg`}
                      alt=""
                      loading="lazy"
                    />
                    <div className="lesson-text">
                      <button
                        type="button"
                        className="lesson-title"
                        onClick={() => setPlaying({ videoId: lesson.videoId, title: lesson.title })}
                      >
                        {lesson.title}
                      </button>
                      <span className="muted small">{humanDuration(lesson.durationSeconds)}</span>
                    </div>
                    <div className="lesson-actions">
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
