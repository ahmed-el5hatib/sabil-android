import { useEffect, useState } from 'react'
import { humanBytes, humanSpeed, percentLabel } from '@core/src/shared/numerals'
import { Ltr, Num } from '@core/src/renderer/src/components/Num'
import { cancelDownload, downloadsState, removeDownload, retryDownload, type DownloadJobEntry } from '../downloads'
import type { Track } from '../player/types'

interface Props {
  onPlay: (tracks: Track[], at: number) => void
}

/**
 * المنزّل: التلاوات والملفات الصوتية المرخّصة المحفوظة على الموبايل.
 *
 * يدعم الاستئناف بعد الانقطاع (HTTP Range)، ونسبة التقدم الحقيقية والسرعة،
 * والتشغيل الكامل بدون إنترنت من المشغل الموحّد.
 */
export default function Downloads({ onPlay }: Props): React.JSX.Element {
  const [tick, setTick] = useState(0)
  const [current, setCurrent] = useState(() => downloadsState())

  useEffect(() => {
    setCurrent(downloadsState())
    const timer = window.setInterval(() => setCurrent(downloadsState()), 900)
    return () => window.clearInterval(timer)
  }, [tick])

  const doneJobs = current.jobs.filter((j) => j.status === 'done')
  const activeJobs = current.jobs.filter((j) => j.status !== 'done')

  const playDone = (job: DownloadJobEntry): void => {
    onPlay(
      [
        {
          kind: 'audio',
          id: `file:${job.name}`,
          title: job.title || job.name.replace(/\.mp3$/i, ''),
          subtitle: job.subtitle || 'منزّل على الجهاز',
          url: `file://${job.path}`
        }
      ],
      0
    )
  }

  return (
    <section className="page">
      <header className="page-head">
        <div>
          <h1 className="display">المنزّل</h1>
          <p className="muted">كل ملف هنا محفوظ على جهازك وبيشتغل من غير إنترنت.</p>
        </div>
      </header>

      {activeJobs.length > 0 ? (
        <article className="card">
          <h2 className="card-title">جاري التنزيل أو متوقّف</h2>
          <ul className="playlist-tracks">
            {activeJobs.map((job) => {
              const pct = job.total > 0 ? Math.min(100, Math.round((job.done / job.total) * 100)) : null
              return (
                <li key={job.name} className="m-dl-item">
                  <div className="m-dl-top">
                    <div className="playlist-track-name">
                      <span>{job.title}</span>
                      <span className="playlist-track-sub">
                        {job.status === 'running' ? (
                          <>
                            {pct !== null ? (
                              <>
                                <Num>{percentLabel(pct)}</Num> ·{' '}
                              </>
                            ) : null}
                            <Num>{humanBytes(job.done)}</Num>
                            {job.total > 0 ? (
                              <>
                                {' من '}
                                <Num>{humanBytes(job.total)}</Num>
                              </>
                            ) : null}
                            {job.speed > 0 ? (
                              <>
                                {' · '}
                                <Num>{humanSpeed(job.speed)}</Num>
                              </>
                            ) : null}
                          </>
                        ) : job.status === 'queued' ? (
                          'في الطابور…'
                        ) : job.status === 'stopped' ? (
                          <>
                            متوقّف عند <Num>{humanBytes(job.done) || '٠ بايت'}</Num>
                          </>
                        ) : (
                          'فشل التنزيل'
                        )}
                      </span>
                    </div>
                    <div className="row">
                      {job.status === 'running' || job.status === 'queued' ? (
                        <button
                          type="button"
                          className="ghost-button small"
                          onClick={() => {
                            cancelDownload(job.name)
                            setTick((v) => v + 1)
                          }}
                        >
                          وقف
                        </button>
                      ) : (
                        <button
                          type="button"
                          className="primary small"
                          onClick={() => {
                            retryDownload(job.name)
                            setTick((v) => v + 1)
                          }}
                        >
                          كمّل
                        </button>
                      )}
                      <button
                        type="button"
                        className="playlist-track-drop"
                        aria-label="امسح"
                        onClick={() => {
                          removeDownload(job.name)
                          setTick((v) => v + 1)
                        }}
                      >
                        ✕
                      </button>
                    </div>
                  </div>
                  {job.status === 'running' || job.status === 'queued' ? (
                    <div className="bar">
                      <div className="bar-fill" style={{ width: `${pct ?? 10}%` }} />
                    </div>
                  ) : null}
                  {job.error ? <p className="muted small error-text" style={{ margin: '4px 0 0' }}>{job.error}</p> : null}
                </li>
              )
            })}
          </ul>
        </article>
      ) : null}

      <article className="card">
        <h2 className="card-title">على الجهاز (أوفلاين)</h2>
        {doneJobs.length === 0 ? (
          <p className="card-note">
            مفيش ملفات منزّلة لسه. افتح أي سورة في «التلاوات» أو «المصحف» ودوس «نزّل» عشان تشتغل من غير نت.
          </p>
        ) : (
          <ul className="playlist-tracks">
            {doneJobs.map((job) => (
              <li key={job.name} className="playlist-track">
                <button type="button" className="playlist-track-name" onClick={() => playDone(job)}>
                  <span>{job.title}</span>
                  <span className="playlist-track-sub">
                    {job.subtitle ? `${job.subtitle} · ` : ''}
                    <Num>{humanBytes(job.done)}</Num>
                  </span>
                </button>
                <button
                  type="button"
                  className="playlist-track-drop"
                  aria-label={`امسح ${job.title}`}
                  onClick={() => {
                    removeDownload(job.name)
                    setTick((v) => v + 1)
                  }}
                >
                  ✕
                </button>
              </li>
            ))}
          </ul>
        )}
      </article>

      <p className="card-note">
        المصادر المباشرة المرخّصة (مثل <Ltr>mp3quran.net</Ltr> أو <Ltr>archive.org</Ltr>) بتتنزّل هنا مع دعم الاستئناف لو
        النت فصل، أما دروس يوتيوب فبتشتغل جوّه التطبيق مباشرة.
      </p>
    </section>
  )
}
