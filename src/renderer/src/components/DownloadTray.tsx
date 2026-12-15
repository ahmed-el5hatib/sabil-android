import { useState } from 'react'
import type { DownloadJob } from '../../../shared/types'
import { humanBytes, humanDuration, humanSpeed } from '../lib/format'

export default function DownloadTray({ jobs }: { jobs: DownloadJob[] }): React.JSX.Element | null {
  const [open, setOpen] = useState(true)
  if (jobs.length === 0) return null

  const active = jobs.filter((job) => job.status === 'running' || job.status === 'queued').length
  const latest = jobs.find((job) => job.status === 'running') ?? jobs[0]

  return (
    <div className={`tray${open ? ' open' : ''}`}>
      <button type="button" className="tray-head" onClick={() => setOpen((value) => !value)}>
        <span>
          {active > 0 ? `بينزّل (${active})` : 'التنزيلات'} — {latest.title}
        </span>
        <span className="muted small">{open ? 'إخفاء' : 'إظهار'}</span>
      </button>

      {open ? (
        <ul className="tray-list">
          {jobs.map((job) => {
            const percent = job.total ? Math.min(100, Math.round((job.downloaded / job.total) * 100)) : null
            return (
              <li key={job.id} className={`job ${job.status}`}>
                <div className="job-main">
                  <span className="job-title">{job.title}</span>
                  <span className="muted small">
                    {job.status === 'running'
                      ? `${percent !== null ? `${percent}% · ` : ''}${humanBytes(job.downloaded)}${job.total ? ` من ${humanBytes(job.total)}` : ''} ${
                          job.speed ? `· ${humanSpeed(job.speed)}` : ''
                        }${job.etaSeconds ? ` · باقي ${humanDuration(job.etaSeconds)}` : ''}`
                      : job.status === 'queued'
                        ? 'في الطابور'
                        : job.status === 'done'
                          ? 'خلص'
                          : job.status === 'stopped'
                            ? 'اتوقف'
                            : 'فشل'}
                  </span>
                  {job.error ? <span className="muted small error-text">{job.error}</span> : null}
                </div>

                {job.status === 'running' || job.status === 'queued' ? (
                  <div className="bar">
                    <div className="bar-fill" style={{ width: `${percent ?? 8}%` }} />
                  </div>
                ) : null}

                <div className="job-actions">
                  {job.status === 'done' ? (
                    <>
                      <button type="button" className="link" onClick={() => void window.sabil.openFile(job.id)}>
                        افتح
                      </button>
                      <button type="button" className="link" onClick={() => void window.sabil.reveal(job.id)}>
                        المجلد
                      </button>
                    </>
                  ) : null}
                  {job.status === 'failed' || job.status === 'stopped' ? (
                    <button type="button" className="link" onClick={() => void window.sabil.retryDownload(job.id)}>
                      جرّب تاني
                    </button>
                  ) : null}
                  {job.status === 'running' || job.status === 'queued' ? (
                    <button type="button" className="link" onClick={() => void window.sabil.stopDownload(job.id)}>
                      وقف
                    </button>
                  ) : (
                    <button type="button" className="link" onClick={() => void window.sabil.removeDownload(job.id)}>
                      شيل
                    </button>
                  )}
                </div>
              </li>
            )
          })}
        </ul>
      ) : null}
    </div>
  )
}
