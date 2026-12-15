import { useCallback, useEffect, useRef, useState } from 'react'
import { clockTime, count, pageNumber, speedLabel, toArabicDigits } from '@core/src/shared/numerals'
import { Num } from '@core/src/renderer/src/components/Num'
import type { PlaylistItem } from '@core/src/shared/playlists'
import { clearPlaybackPosition, savePlaybackPosition } from '../api'
import { downloadTrack, isDownloaded, localPath } from '../downloads'
import { trackKey, type Track } from './types'

interface Props {
  queue: Track[]
  index: number
  favIds: Set<string>
  onToggleFavorite: (item: PlaylistItem) => void
  onIndex: (index: number) => void
  onClose: () => void
}

interface NativeState {
  title: string
  subtitle: string
  playing: boolean
  position: number
  duration: number
  speed: number
  index: number
  size: number
  token?: number
  error?: string
}

const SPEEDS = [0.75, 1, 1.25, 1.5, 1.75, 2]
const SLEEP_OPTIONS = [15, 30, 45, 60]

function toPlaylistItem(track: Track): PlaylistItem {
  return {
    videoId: trackKey(track),
    title: track.title,
    channel: track.subtitle,
    durationSeconds: track.durationSeconds ?? 0,
    audioUrl: track.kind === 'audio' ? (track.url ?? null) : null,
    playlistId: track.playlistId ?? null
  }
}

/**
 * Unified mobile player shared across lessons, series, recitations, playlists,
 * favorites, and offline downloads.
 *
 * - Audio tracks run inside Android's native foreground PlaybackService (survives
 *   screen off, lock screen controls, MediaSession, exact position restore).
 * - Video lessons run inside a headless YouTube embed (controls=0&enablejsapi=1)
 *   driven by Sabil's own transport chrome, stopping background audio first.
 */
export default function Player({
  queue,
  index,
  favIds,
  onToggleFavorite,
  onIndex,
  onClose
}: Props): React.JSX.Element {
  const [state, setState] = useState<NativeState | null>(null)
  const [speed, setSpeed] = useState(1)
  const [sleepMinutes, setSleepMinutes] = useState<number | null>(null)
  const [sleepAt, setSleepAt] = useState<number | null>(null)
  const [unavailable, setUnavailable] = useState(false)
  const [lists, setLists] = useState<Array<{ id: string; name: string }>>([])
  const [added, setAdded] = useState('')
  const [downloadedNow, setDownloadedNow] = useState(false)
  const [showQueue, setShowQueue] = useState(false)
  const [ytPlaying, setYtPlaying] = useState(true)
  const [ytNativeControls, setYtNativeControls] = useState(false)

  const iframeRef = useRef<HTMLIFrameElement | null>(null)
  const sentKeyRef = useRef('')
  const sentTokenRef = useRef(0)
  const native = window.SabilNative
  const track = queue[index]
  const isVideo = track?.kind === 'video'
  const id = track ? trackKey(track) : ''
  const isFav = Boolean(id && favIds.has(id))

  const embedUrl = isVideo
    ? track?.videoId
      ? `https://www.youtube.com/embed/${encodeURIComponent(track.videoId)}?controls=${ytNativeControls ? 1 : 0}&enablejsapi=1&playsinline=1&rel=0&modestbranding=1&iv_load_policy=3&autoplay=1${
          track.playlistId ? `&list=${encodeURIComponent(track.playlistId)}` : ''
        }${track.startSeconds && track.startSeconds > 3 ? `&start=${Math.floor(track.startSeconds)}` : ''}`
      : track?.playlistId
        ? `https://www.youtube.com/embed/videoseries?list=${encodeURIComponent(track.playlistId)}&controls=${ytNativeControls ? 1 : 0}&enablejsapi=1&playsinline=1&rel=0&modestbranding=1&iv_load_policy=3&autoplay=1`
        : null
    : null

  // Refresh playlist dropdown and download status when track changes.
  useEffect(() => {
    if (!track) return
    setAdded('')
    setDownloadedNow(track.kind === 'audio' && isDownloaded(track))
    void window.sabil
      .playlists()
      .then((pl: Array<{ id: string; name: string }>) => setLists(pl ?? []))
      .catch(() => undefined)
    savePlaybackPosition({
      videoId: trackKey(track),
      title: track.title,
      channel: track.subtitle,
      seconds: Math.max(4, track.startSeconds ?? 4),
      durationSeconds: track.durationSeconds ?? null,
      at: Date.now(),
      playlistId: track.playlistId ?? null,
      audioUrl: track.kind === 'audio' ? (track.url ?? null) : null
    })
  }, [track])

  // Stop background audio immediately when playing a video lesson so streams never collide.
  useEffect(() => {
    if (isVideo) {
      native?.playerStop?.()
      setYtPlaying(true)
      return
    }
    if (!native?.playQueue && !native?.playQueueAt) {
      setUnavailable(true)
      return
    }
    const key = `${index}:${queue.length}:${queue[0]?.url ?? ''}:${queue[index]?.url ?? ''}`
    if (sentKeyRef.current === key) return
    sentKeyRef.current = key
    const token = Date.now() + Math.floor(Math.random() * 1000)
    sentTokenRef.current = token
    const prepared = queue.map((entry) =>
      entry.kind === 'audio' && isDownloaded(entry) ? { ...entry, url: localPath(entry) ?? entry.url } : entry
    )
    const startMs = Math.max(0, Math.floor((track?.startSeconds ?? 0) * 1000))
    if (native.playQueueAt) {
      native.playQueueAt(JSON.stringify(prepared), index, token, startMs)
    } else {
      native.playQueue?.(JSON.stringify(prepared), index)
    }
  }, [native, queue, index, isVideo, track?.startSeconds])

  // Poll PlaybackService snapshot with queueToken guard (fixes index-0 snap-back bug).
  useEffect(() => {
    if (isVideo || !native?.playerState) return
    const tick = (): void => {
      const raw = native.playerState?.()
      if (!raw) return
      try {
        const next = JSON.parse(raw) as NativeState
        // Ignore stale snapshot from an earlier queue until our new queueToken arrives.
        if (sentTokenRef.current > 0 && next.token && next.token !== sentTokenRef.current) return
        setState(next)
        if (next.speed) setSpeed(next.speed)
        if (typeof next.index === 'number' && next.index !== index && next.index >= 0 && next.index < queue.length) {
          onIndex(next.index)
        }
        if (track && next.position > 3000) {
          savePlaybackPosition({
            videoId: trackKey(track),
            title: track.title,
            channel: track.subtitle,
            seconds: Math.floor(next.position / 1000),
            durationSeconds: next.duration > 0 ? Math.floor(next.duration / 1000) : null,
            at: Date.now(),
            audioUrl: track.url ?? null
          })
        }
        if (track && next.duration > 0 && next.position >= next.duration - 2000 && !next.playing) {
          clearPlaybackPosition(trackKey(track))
        }
      } catch {
        // ignore transient half-read
      }
    }
    tick()
    const timer = window.setInterval(tick, 550)
    return () => window.clearInterval(timer)
  }, [native, index, onIndex, isVideo, queue.length, track])

  // Sleep timer for both audio and video paths.
  useEffect(() => {
    if (!sleepAt) return
    const idTimer = window.setInterval(() => {
      if (Date.now() >= sleepAt) {
        setSleepAt(null)
        setSleepMinutes(null)
        if (isVideo) {
          postYt('pauseVideo')
          setYtPlaying(false)
        } else {
          native?.playerToggle?.()
        }
      }
    }, 1000)
    return () => window.clearInterval(idTimer)
  }, [sleepAt, isVideo, native])

  const postYt = (func: string, args: unknown[] = []): void => {
    try {
      iframeRef.current?.contentWindow?.postMessage(JSON.stringify({ event: 'command', func, args }), '*')
    } catch {
      // ignore
    }
  }

  const toggle = useCallback(() => {
    if (isVideo) {
      if (ytPlaying) {
        postYt('pauseVideo')
        setYtPlaying(false)
      } else {
        postYt('playVideo')
        setYtPlaying(true)
      }
      return
    }
    native?.playerToggle?.()
  }, [isVideo, ytPlaying, native])

  const seek = useCallback(
    (ms: number) => {
      if (isVideo) return
      native?.playerSeek?.(Math.max(0, ms))
    },
    [isVideo, native]
  )

  const changeSpeed = useCallback(
    (value: number) => {
      setSpeed(value)
      if (isVideo) {
        postYt('setPlaybackRate', [value])
      } else {
        native?.playerSpeed?.(value)
      }
    },
    [isVideo, native]
  )

  const stepQueue = (delta: number): void => {
    if (!isVideo && native) {
      if (delta > 0) native.playerNext?.()
      else native.playerPrevious?.()
      return
    }
    const next = index + delta
    if (next >= 0 && next < queue.length) onIndex(next)
  }

  const playing = isVideo ? ytPlaying : (state?.playing ?? false)
  const positionSec = (state?.position ?? 0) / 1000
  const durationSec = (state?.duration ?? 0) / 1000
  const title = (isVideo ? track?.title : state?.title) || track?.title || ''
  const subtitle = (isVideo ? track?.subtitle : state?.subtitle) || track?.subtitle || ''
  const errorMessage = !isVideo && state?.error ? state.error : null
  const isOffline = Boolean(track && track.kind === 'audio' && (downloadedNow || track.url?.startsWith('file://')))

  return (
    <div className="m-player" role="dialog" aria-label="المشغل">
      <div className="m-player-head">
        <button type="button" className="m-player-close" onClick={onClose} aria-label="إغلاق">
          ✕
        </button>
        <div className="m-player-titles">
          <div className="m-player-title">{title}</div>
          <div className="m-player-sub">
            <span>{subtitle}</span>
            {isOffline ? <span className="m-pill-gold">أوفلاين</span> : null}
          </div>
        </div>
        {track ? (
          <button
            type="button"
            className={`m-heart${isFav ? ' on' : ''}`}
            aria-label={isFav ? 'شيل من المفضلة' : 'أضف للمفضلة'}
            onClick={() => {
              onToggleFavorite(toPlaylistItem(track))
              setAdded(isFav ? 'اتشال من المفضلة' : 'اتضاف للمفضلة')
            }}
          >
            {isFav ? '★' : '☆'}
          </button>
        ) : null}
      </div>

      {track ? (
        <div className="m-addrow">
          <select
            className="m-addselect"
            value=""
            aria-label="أضف إلى قائمة"
            onChange={async (event) => {
              let targetId = event.target.value
              if (!targetId) return
              try {
                if (targetId === '__new') {
                  const res = (await window.sabil.playlistCreate(track.title)) as {
                    playlists: Array<{ id: string; name: string }>
                  }
                  targetId = res.playlists[0]?.id ?? ''
                  setLists(res.playlists ?? [])
                }
                if (targetId) {
                  await window.sabil.playlistAdd(targetId, toPlaylistItem(track))
                  setAdded('اتضاف للقائمة')
                }
              } catch {
                setAdded('مقدرناش نضيفه للقائمة')
              }
            }}
          >
            <option value="">+ أضف لقائمة…</option>
            {lists.map((entry) => (
              <option key={entry.id} value={entry.id}>
                {entry.name}
              </option>
            ))}
            <option value="__new">قائمة جديدة باسم المقطع…</option>
          </select>

          {track.kind === 'audio' ? (
            isOffline ? (
              <span className="m-addnote">منزّل على الجهاز</span>
            ) : (
              <button
                type="button"
                className="m-download"
                onClick={() => {
                  downloadTrack(track)
                  setAdded('بدأ التنزيل — تابعه من «المنزّل»')
                }}
              >
                نزّل
              </button>
            )
          ) : (
            <button
              type="button"
              className="m-download"
              onClick={() => setYtNativeControls((v) => !v)}
            >
              {ytNativeControls ? 'إخفاء أزرار يوتيوب' : 'تحكم يوتيوب'}
            </button>
          )}

          {queue.length > 1 ? (
            <button type="button" className="m-download" onClick={() => setShowQueue((v) => !v)}>
              القائمة (<Num>{pageNumber(queue.length)}</Num>)
            </button>
          ) : null}
        </div>
      ) : null}

      {added ? <p className="m-player-note">{added}</p> : null}
      {errorMessage ? <p className="m-player-note m-warn">{errorMessage}</p> : null}

      {isVideo ? (
        embedUrl ? (
          <div className="m-video-box">
            <iframe
              ref={iframeRef}
              className="m-video"
              src={embedUrl}
              title={title}
              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen"
              allowFullScreen
            />
          </div>
        ) : (
          <p className="m-player-note m-warn">الدرس ده مش متاح للتشغيل دلوقتي.</p>
        )
      ) : (
        <>
          <input
            className="m-seek"
            type="range"
            min={0}
            max={Math.max(1, Math.floor(durationSec))}
            value={Math.min(Math.floor(positionSec), Math.max(1, Math.floor(durationSec)))}
            onChange={(event) => seek(Number(event.target.value) * 1000)}
            aria-label="موضع التشغيل"
          />
          <div className="m-times">
            <span>
              <Num>{clockTime(positionSec)}</Num>
            </span>
            <span>
              <Num>{clockTime(durationSec)}</Num>
            </span>
          </div>
        </>
      )}

      <div className="m-transport">
        <button
          type="button"
          className="m-round"
          disabled={index <= 0}
          onClick={() => stepQueue(-1)}
          aria-label="اللي قبله"
        >
          ⏮
        </button>
        {!isVideo ? (
          <button
            type="button"
            className="m-round"
            onClick={() => seek((state?.position ?? 0) - 15000)}
            aria-label="ارجع ١٥ ثانية"
          >
            ↺<Num>{toArabicDigits(15)}</Num>
          </button>
        ) : null}
        <button type="button" className="m-play" onClick={toggle} aria-label={playing ? 'إيقاف' : 'تشغيل'}>
          {playing ? '❚❚' : '▶'}
        </button>
        {!isVideo ? (
          <button
            type="button"
            className="m-round"
            onClick={() => seek((state?.position ?? 0) + 15000)}
            aria-label="قدّم ١٥ ثانية"
          >
            <Num>{toArabicDigits(15)}</Num>↻
          </button>
        ) : null}
        <button
          type="button"
          className="m-round"
          disabled={index + 1 >= queue.length}
          onClick={() => stepQueue(1)}
          aria-label="اللي بعده"
        >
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
            <Num>{speedLabel(value)}</Num>×
          </button>
        ))}
        <select
          className="m-addselect"
          value={sleepMinutes ? String(sleepMinutes) : 'off'}
          aria-label="مؤقت النوم"
          onChange={(event) => {
            const v = event.target.value
            if (v === 'off') {
              setSleepMinutes(null)
              setSleepAt(null)
            } else {
              const m = Number(v)
              setSleepMinutes(m)
              setSleepAt(Date.now() + m * 60_000)
            }
          }}
        >
          <option value="off">مؤقت: مقفول</option>
          {SLEEP_OPTIONS.map((m) => (
            <option key={m} value={String(m)}>
              {count(m, true)} دقيقة
            </option>
          ))}
        </select>
      </div>

      {showQueue && queue.length > 1 ? (
        <ul className="m-queue-list">
          {queue.map((item, idx) => (
            <li key={`${trackKey(item)}-${idx}`} className={idx === index ? 'active' : ''}>
              <button
                type="button"
                onClick={() => {
                  onIndex(idx)
                  setShowQueue(false)
                }}
              >
                <span className="m-queue-num">
                  <Num>{pageNumber(idx + 1)}</Num>
                </span>
                <span className="m-queue-title">{item.title}</span>
              </button>
            </li>
          ))}
        </ul>
      ) : null}

      {unavailable && !isVideo ? (
        <p className="m-player-note">التشغيل الصوتي في الخلفية بيشتغل على جهاز أندرويد. دي معاينة للواجهة.</p>
      ) : null}

      {queue.length > 1 ? (
        <p className="m-player-note">
          <Num>{pageNumber((!isVideo ? (state?.index ?? index) : index) + 1)}</Num> من{' '}
          <Num>{pageNumber(queue.length)}</Num>
        </p>
      ) : null}
    </div>
  )
}
