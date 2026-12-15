import { useCallback, useEffect, useRef, useState } from 'react'
import { toArabicDigits } from '../../../src/renderer/src/lib/format'
import type { Track } from './types'

interface Props {
  track: Track
  queue: Track[]
  onNext: () => void
  onPrevious: () => void
  onClose: () => void
}

const SPEEDS = [0.75, 1, 1.25, 1.5, 2]

/** ٠٫٧٥ not ٠.٧٥: the Arabic decimal separator, and no trailing zeros. */
const speedLabel = (value: number): string => toArabicDigits(String(value).replace('.', '\u066B'))

function clock(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return toArabicDigits('0:00')
  const total = Math.floor(seconds)
  return toArabicDigits(`${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`)
}

/**
 * Sabil's player, in Sabil's own design.
 *
 * A recitation is ours end to end: an audio element, our transport, our seek
 * bar, our speed. A lesson is a YouTube playlist drawn without YouTube's
 * chrome, and our transport drives it; the stream still comes from YouTube,
 * which is the only thing allowed to serve it.
 */
export default function Player({ track, queue, onNext, onPrevious, onClose }: Props): React.JSX.Element {
  const audio = useRef<HTMLAudioElement | null>(null)
  const frame = useRef<HTMLIFrameElement | null>(null)
  const [playing, setPlaying] = useState(false)
  const [position, setPosition] = useState(0)
  const [duration, setDuration] = useState(0)
  const [speed, setSpeed] = useState(1)
  const [failed, setFailed] = useState(false)

  const isAudio = track.kind === 'audio'

  /** Audio: the element is the truth. Video: commands go to the frame. */
  useEffect(() => {
    setPosition(0)
    setDuration(0)
    setFailed(false)
    setPlaying(false)
    const element = audio.current
    if (isAudio && element) {
      element.playbackRate = speed
      element.play().then(
        () => setPlaying(true),
        () => setFailed(true)
      )
    }
  }, [track, isAudio, speed])

  const toggle = useCallback(() => {
    if (isAudio) {
      const element = audio.current
      if (!element) return
      if (element.paused) {
        void element.play().then(() => setPlaying(true), () => setFailed(true))
      } else {
        element.pause()
        setPlaying(false)
      }
      return
    }
    const win = frame.current?.contentWindow
    if (!win) return
    win.postMessage(JSON.stringify({ event: 'command', func: playing ? 'pauseVideo' : 'playVideo', args: [] }), '*')
    setPlaying((value) => !value)
  }, [isAudio, playing])

  const seek = useCallback(
    (to: number) => {
      if (isAudio) {
        const element = audio.current
        if (element && Number.isFinite(to)) element.currentTime = to
        return
      }
      frame.current?.contentWindow?.postMessage(
        JSON.stringify({ event: 'command', func: 'seekTo', args: [to, true] }),
        '*'
      )
    },
    [isAudio]
  )

  const changeSpeed = useCallback(
    (value: number) => {
      setSpeed(value)
      if (isAudio && audio.current) audio.current.playbackRate = value
      else
        frame.current?.contentWindow?.postMessage(
          JSON.stringify({ event: 'command', func: 'setPlaybackRate', args: [value] }),
          '*'
        )
    },
    [isAudio]
  )

  const skip = (by: number): void => seek(Math.max(0, position + by))

  return (
    <div className="m-player" role="dialog" aria-label="المشغل">
      <div className="m-player-head">
        <button type="button" className="m-player-close" onClick={onClose} aria-label="إغلاق">
          ✕
        </button>
        <div className="m-player-titles">
          <div className="m-player-title">{track.title}</div>
          <div className="m-player-sub">{track.subtitle}</div>
        </div>
      </div>

      {isAudio ? (
        <audio
          ref={audio}
          src={track.url}
          preload="metadata"
          onTimeUpdate={(event) => setPosition(event.currentTarget.currentTime)}
          onDurationChange={(event) => setDuration(event.currentTarget.duration)}
          onEnded={() => {
            setPlaying(false)
            onNext()
          }}
          onError={() => setFailed(true)}
        />
      ) : (
        <div className="m-player-frame">
          <iframe
            ref={frame}
            title={track.title}
            src={`https://www.youtube.com/embed/videoseries?list=${track.playlistId}&controls=0&modestbranding=1&rel=0&playsinline=1&enablejsapi=1&iv_load_policy=3&disablekb=1`}
            allow="autoplay; encrypted-media; picture-in-picture"
            allowFullScreen
          />
        </div>
      )}

      {isAudio ? (
        <>
          <input
            className="m-seek"
            type="range"
            min={0}
            max={Math.max(1, Math.round(duration))}
            value={Math.min(position, duration || 1)}
            onChange={(event) => seek(Number(event.target.value))}
            aria-label="موضع التشغيل"
          />
          <div className="m-times">
            <span>{clock(position)}</span>
            <span>{clock(duration)}</span>
          </div>
        </>
      ) : null}

      <div className="m-transport">
        <button type="button" className="m-round" onClick={onPrevious} aria-label="اللي قبله">
          ⏮
        </button>
        {isAudio ? (
          <button type="button" className="m-round" onClick={() => skip(-15)} aria-label="ارجع ١٥ ثانية">
            ١٥−
          </button>
        ) : null}
        <button type="button" className="m-play" onClick={toggle} aria-label={playing ? 'إيقاف' : 'تشغيل'}>
          {playing ? '❚❚' : '▶'}
        </button>
        {isAudio ? (
          <button type="button" className="m-round" onClick={() => skip(15)} aria-label="قدّم ١٥ ثانية">
            ١٥+
          </button>
        ) : null}
        <button type="button" className="m-round" onClick={onNext} aria-label="اللي بعده">
          ⏭
        </button>
      </div>

      <div className="m-speeds">
        {SPEEDS.map((value) => (
          <button
            key={value}
            type="button"
            className={`m-speed${speed === value ? ' active' : ''}`}
            onClick={() => changeSpeed(value)}
          >
            <span dir="ltr">{speedLabel(value)}</span>×
          </button>
        ))}
      </div>

      {failed ? <p className="m-player-note">مش عارف يشغّل التلاوة دي. اتأكد من النت وجرّب تاني.</p> : null}
      {queue.length > 1 ? <p className="m-player-note">{toArabicDigits(queue.length)} في القائمة</p> : null}
    </div>
  )
}
