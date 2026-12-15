import { useEffect, useState } from 'react'
import { toArabicDigits } from '../../../src/renderer/src/lib/format'
import type { Track } from '../player/types'
import { remove, state } from '../downloads'

interface Props {
  onPlay: (tracks: Track[], at: number) => void
}

const size = (bytes: number): string => {
  const mb = bytes / (1024 * 1024)
  return `${toArabicDigits(mb < 10 ? mb.toFixed(1).replace('.', '\u066B') : String(Math.round(mb)))} ميجا`
}

/**
 * What is actually on the phone.
 *
 * The recitations, saved as files, so they play with no network. A lesson is not
 * here and will not be: YouTube's terms do not allow keeping its videos.
 */
export default function Downloads({ onPlay }: Props): React.JSX.Element {
  const [tick, setTick] = useState(0)
  const [current, setCurrent] = useState(state())

  useEffect(() => {
    setCurrent(state())
    const timer = window.setInterval(() => setCurrent(state()), 1200)
    return () => window.clearInterval(timer)
  }, [tick])

  const playing = Object.keys(current.progress)

  return (
    <section className="page">
      <h2 className="page-title">المنزّل</h2>

      <article className="card">
        <h3 className="card-title">على الجهاز</h3>
        {current.files.length === 0 && playing.length === 0 ? (
          <p className="card-note">
            مفيش حاجة منزّلة. افتح أي تلاوة في المشغل ودوس «نزّل»، وهتلاقيها هنا وتشتغل من غير نت.
          </p>
        ) : (
          <ul className="playlist-tracks">
            {current.files.map((file) => (
              <li key={file.name} className="playlist-track">
                <button
                  type="button"
                  className="playlist-track-name"
                  onClick={() =>
                    onPlay(
                      [
                        {
                          kind: 'audio',
                          title: file.name.replace(/\.mp3$/i, ''),
                          subtitle: 'منزّل على الجهاز',
                          url: `file://${file.path}`
                        }
                      ],
                      0
                    )
                  }
                >
                  {file.name.replace(/\.mp3$/i, '')}
                  <span className="playlist-track-sub">{size(file.size)}</span>
                </button>
                <button
                  type="button"
                  className="playlist-track-drop"
                  aria-label={`امسح ${file.name}`}
                  onClick={() => {
                    remove(file.name)
                    setTick((value) => value + 1)
                  }}
                >
                  ✕
                </button>
              </li>
            ))}
            {playing.map((name) => {
              const entry = current.progress[name]
              const percent = entry && entry.total > 0 ? Math.round((entry.done / entry.total) * 100) : null
              return (
                <li key={`p-${name}`} className="playlist-track">
                  <span className="playlist-track-name">
                    {name.replace(/\.mp3$/i, '')}
                    <span className="playlist-track-sub">
                      بينزل{percent === null ? '' : ` · ${toArabicDigits(percent)}٪`}
                    </span>
                  </span>
                </li>
              )
            })}
          </ul>
        )}
      </article>

      <p className="card-note">
        التلاوات بس هي اللي بتنزل، لأنها ملفات متاحة للتحميل. الدروس بتتفرج في المشغل ومش بتتخزن على الجهاز.
      </p>
    </section>
  )
}
