import { useCallback, useEffect, useRef, useState } from 'react'
import { toArabicDigits } from '../../../src/renderer/src/lib/format'
import { addToPlaylist, createPlaylist, isFavorite, playlists, remember, toggleFavorite } from '../storage'
import { download, fileNameFor, isDownloaded, localPath } from '../downloads'
import type { Track } from './types'

interface Props {
  queue: Track[]
  index: number
  onIndex: (index: number) => void
  onClose: () => void
}

interface State {
  title: string
  subtitle: string
  playing: boolean
  position: number
  duration: number
  speed: number
  index: number
  size: number
}

const SPEEDS = [0.75, 1, 1.25, 1.5, 2]

/** ٠٫٧٥ not ٠.٧٥: the Arabic decimal separator, and no trailing zeros. */
const speedLabel = (value: number): string => toArabicDigits(String(value).replace('.', '\u066B'))

function clock(ms: number): string {
  const total = Math.floor(Math.max(0, ms) / 1000)
  return toArabicDigits(`${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`)
}

/**
 * Sabil's player screen.
 *
 * It draws and it sends commands; the MediaPlayer in the foreground service owns
 * the queue, the position and the speed, so what is on screen is the service's
 * answer and not a copy kept in the page. That is also why leaving the app and
 * coming back shows the same position: the page can be destroyed, the service
 * cannot.
 */
export default function Player({ queue, index, onIndex, onClose }: Props): React.JSX.Element {
  const [state, setState] = useState<State | null>(null)
  const [speed, setSpeed] = useState(1)
  const [unavailable, setUnavailable] = useState(false)
  const [favourite, setFavourite] = useState(false)
  const [lists, setLists] = useState<Array<{ id: string; name: string }>>([])
  const [added, setAdded] = useState('')
  const sent = useRef<string>('')
  const native = window.SabilNative
  const track = queue[index]
  /** A lesson is a YouTube video: it draws here, and the audio service stays out of it. */
  const isVideo = track?.kind === 'video'
  const embed = isVideo
    ? track?.videoId
      ? `https://www.youtube-nocookie.com/embed/${track.videoId}?playsinline=1&rel=0&modestbranding=1&autoplay=1`
      : track?.playlistId
        ? `https://www.youtube-nocookie.com/embed/videoseries?list=${track.playlistId}&playsinline=1&rel=0&autoplay=1`
        : null
    : null

  /** One command carries the whole queue; the service walks it from there. */
  useEffect(() => {
    if (isVideo) return
    if (!native?.playQueue) {
      setUnavailable(true)
      return
    }
    const key = `${index}:${queue.length}:${queue[0]?.url ?? queue[0]?.playlistId ?? ''}`
    if (sent.current === key) return
    sent.current = key
    // A sura already on the phone plays from the phone, with no network at all.
    const prepared = queue.map((entry) =>
      entry.kind === 'audio' && isDownloaded(entry) ? { ...entry, url: localPath(entry) ?? entry.url } : entry
    )
    native.playQueue(JSON.stringify(prepared), index)
  }, [native, queue, index, isVideo])

  useEffect(() => {
    if (isVideo || !native?.playerState) return
    const tick = (): void => {
      const raw = native.playerState?.()
      if (!raw) return
      try {
        const next = JSON.parse(raw) as State
        setState(next)
        if (next.speed) setSpeed(next.speed)
        if (next.index !== index) onIndex(next.index)
      } catch {
        /* a half-written snapshot is not worth a broken screen */
      }
    }
    tick()
    const timer = window.setInterval(tick, 600)
    return () => window.clearInterval(timer)
  }, [native, index, onIndex, isVideo])

  // Whatever starts playing is what «كمّل اللي بدأته» remembers.
  useEffect(() => {
    if (!track) return
    remember({
      kind: track.kind,
      title: track.title,
      subtitle: track.subtitle,
      url: track.url,
      playlistId: track.playlistId,
      videoId: track.videoId
    })
    setFavourite(isFavorite(track))
    setLists(playlists().map((entry) => ({ id: entry.id, name: entry.name })))
  }, [track])

  const toggle = useCallback(() => native?.playerToggle?.(), [native])
  const seek = useCallback((ms: number) => native?.playerSeek?.(ms), [native])
  const changeSpeed = useCallback(
    (value: number) => {
      setSpeed(value)
      native?.playerSpeed?.(value)
    },
    [native]
  )
  const skip = (ms: number): void => seek((state?.position ?? 0) + ms)

  const playing = state?.playing ?? false
  const position = state?.position ?? 0
  const duration = state?.duration ?? 0
  const title = (isVideo ? track?.title : state?.title) || queue[index]?.title || ''
  const subtitle = (isVideo ? track?.subtitle : state?.subtitle) || queue[index]?.subtitle || ''

  return (
    <div className="m-player" role="dialog" aria-label="المشغل">
      <div className="m-player-head">
        <button type="button" className="m-player-close" onClick={onClose} aria-label="إغلاق">
          ✕
        </button>
        <div className="m-player-titles">
          <div className="m-player-title">{title}</div>
          <div className="m-player-sub">{subtitle}</div>
        </div>
        <button
          type="button"
          className={`m-heart${favourite ? ' on' : ''}`}
          aria-label={favourite ? 'شيل من المفضلة' : 'ضيف للمفضلة'}
          onClick={() => {
            if (!track) return
            const now = toggleFavorite({
              kind: track.kind,
              title: track.title,
              subtitle: track.subtitle,
              url: track.url,
              playlistId: track.playlistId,
              videoId: track.videoId
            })
            setFavourite(now)
            setAdded(now ? 'بقى في المفضلة' : 'اتشال من المفضلة')
          }}
        >
          {favourite ? '♥' : '♡'}
        </button>
      </div>

      {track ? (
        <div className="m-addrow">
          <select
            className="m-addselect"
            value=""
            aria-label="ضيف لقائمة"
            onChange={(event) => {
              if (!track) return
              let id = event.target.value
              if (id === '__new') {
                const created = createPlaylist(track.title)
                id = created.id
              }
              if (!id) return
              addToPlaylist(id, {
                kind: track.kind,
                title: track.title,
                subtitle: track.subtitle,
                url: track.url,
                playlistId: track.playlistId,
                videoId: track.videoId
              })
              setLists(playlists().map((entry) => ({ id: entry.id, name: entry.name })))
              setAdded('اتضاف للقائمة')
            }}
          >
            <option value="">ضيف لقائمة…</option>
            {lists.map((entry) => (
              <option key={entry.id} value={entry.id}>
                {entry.name}
              </option>
            ))}
            <option value="__new">قائمة جديدة باسم الدرس</option>
          </select>
          {track && track.kind === 'audio' ? (
            isDownloaded(track) ? (
              <span className="m-addnote">منزّل على الجهاز</span>
            ) : (
              <button type="button" className="m-download" onClick={() => download(track)}>
                نزّل {fileNameFor(track).replace('.mp3', '')}
              </button>
            )
          ) : null}
          {added ? <span className="m-addnote">{added}</span> : null}
        </div>
      ) : null}

      {isVideo ? (
        embed ? (
          <iframe
            className="m-video"
            src={embed}
            title={title}
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen"
            allowFullScreen
          />
        ) : (
          <p className="m-player-note">الدرس ده مش متاح للتشغيل هنا.</p>
        )
      ) : (
        <>
      <input
        className="m-seek"
        type="range"
        min={0}
        max={Math.max(1, duration)}
        value={Math.min(position, duration || 1)}
        onChange={(event) => seek(Number(event.target.value))}
        aria-label="موضع التشغيل"
      />
      <div className="m-times">
        <span>{clock(position)}</span>
        <span>{clock(duration)}</span>
      </div>

      <div className="m-transport">
        <button type="button" className="m-round" onClick={() => native?.playerPrevious?.()} aria-label="اللي قبله">
          ⏮
        </button>
        <button type="button" className="m-round" onClick={() => skip(-15000)} aria-label="ارجع ١٥ ثانية">
          ١٥−
        </button>
        <button type="button" className="m-play" onClick={toggle} aria-label={playing ? 'إيقاف' : 'تشغيل'}>
          {playing ? '❚❚' : '▶'}
        </button>
        <button type="button" className="m-round" onClick={() => skip(15000)} aria-label="قدّم ١٥ ثانية">
          ١٥+
        </button>
        <button type="button" className="m-round" onClick={() => native?.playerNext?.()} aria-label="اللي بعده">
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
        </>
      )}

      {unavailable ? (
        <p className="m-player-note">التشغيل بيشتغل على الموبايل. الشاشة دي معاينة في المتصفح.</p>
      ) : null}
      {queue.length > 1 ? (
        <p className="m-player-note">
          {(state?.index ?? index) + 1} من {toArabicDigits(queue.length)}
        </p>
      ) : null}
    </div>
  )
}
