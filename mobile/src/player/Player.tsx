import { useCallback, useEffect, useRef, useState } from 'react'
import { clockTime, count, pageNumber, percentLabel, speedLabel, toArabicDigits } from '@core/src/shared/numerals'
import { Num } from '@core/src/renderer/src/components/Num'
import Thumb from '@core/src/renderer/src/components/Thumb'
import type { PlaylistItem } from '@core/src/shared/playlists'
import { clearPlaybackPosition, resolveYouTubeAudio, savePlaybackPosition } from '../api'
import { downloadTrack, isDownloaded, localPath } from '../downloads'
import { trackKey, type Track } from './types'

interface Props {
  queue: Track[]
  index: number
  defaultAudioOnly: boolean
  volume?: number
  minimized: boolean
  favIds: Set<string>
  onToggleFavorite: (item: PlaylistItem) => void
  onIndex: (index: number) => void
  onVolumeChange?: (volume: number) => void
  onMinimize: () => void
  onExpand: () => void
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
    audioUrl: track.url ?? null,
    playlistId: track.playlistId ?? null
  }
}

/**
 * Unified mobile player shared across podcasts, lessons, series, recitations,
 * playlists, favorites, and offline downloads.
 *
 * - Direct audio tracks (Quran recitations, official Podcast RSS episodes, offline
 *   downloads) always play in Android's foreground PlaybackService (screen off,
 *   lock-screen controls, MediaSession, exact resume).
 * - YouTube lessons/podcasts offer an instant «صوت / فيديو» switch honoring
 *   `settings.audioOnly`:
 *     • In «صوت» mode: calls the isolated YouTubeAudioResolver to stream pure M4A
 *       audio through PlaybackService (screen off + lock screen + ~85% less data!),
 *       falling back seamlessly to the official YouTube embed behind an audio cover
 *       card if YouTube rejects or changes.
 *     • In «فيديو» mode: hands off the exact current second to the in-app YouTube
 *       embed with live seekbar + ↺١٥ / ١٥↻ via YouTube's postMessage API.
 * - Supports minimizing (`⌄`) into a sleek bottom mini-player bar so playback
 *   continues seamlessly while browsing Mushaf, Duas, or Podcasts.
 */
export default function Player({
  queue,
  index,
  defaultAudioOnly,
  volume: initialVolume,
  minimized,
  favIds,
  onToggleFavorite,
  onIndex,
  onVolumeChange,
  onMinimize,
  onExpand,
  onClose
}: Props): React.JSX.Element {
  const track = queue[index]
  const native = window.SabilNative
  const hasDirectAudio = Boolean(track && (track.kind === 'audio' || track.url))
  const canToggleVideo = Boolean(track && (track.videoId || track.playlistId) && !track.videoId?.startsWith('rss:'))

  // User-chosen view mode for YouTube items: 'audio' (default if settings.audioOnly) or 'video'
  const [preferAudio, setPreferAudio] = useState<boolean>(() => defaultAudioOnly)
  const [resolvedAudio, setResolvedAudio] = useState<{
    videoId: string
    url: string
    ua?: string
    durationSeconds?: number
  } | null>(null)
  const [resolvingAudio, setResolvingAudio] = useState(false)
  const [audioFallbackNote, setAudioFallbackNote] = useState<string | null>(null)
  const [handoffSec, setHandoffSec] = useState<number>(0)

  const [state, setState] = useState<NativeState | null>(null)
  const [speed, setSpeed] = useState(1)
  const [vol, setVol] = useState<number>(() => {
    if (typeof initialVolume === 'number' && Number.isFinite(initialVolume)) {
      return Math.max(0, Math.min(1, initialVolume))
    }
    try {
      const saved = Number(window.localStorage.getItem('sabil.volume'))
      if (Number.isFinite(saved) && saved >= 0 && saved <= 1) return saved
    } catch {
      // ignore
    }
    return 1
  })
  const [muted, setMuted] = useState(false)
  const lastNonZeroVolRef = useRef(1)
  const volSaveTimerRef = useRef<number | null>(null)
  if (vol > 0.05) lastNonZeroVolRef.current = vol
  const [sleepMinutes, setSleepMinutes] = useState<number | null>(null)
  const [sleepAt, setSleepAt] = useState<number | null>(null)
  const [unavailable, setUnavailable] = useState(false)
  const [lists, setLists] = useState<Array<{ id: string; name: string }>>([])
  const [added, setAdded] = useState('')
  const [downloadedNow, setDownloadedNow] = useState(false)
  const [showQueue, setShowQueue] = useState(false)
  const [ytPlaying, setYtPlaying] = useState(true)
  const [ytPosSec, setYtPosSec] = useState(0)
  const [ytDurSec, setYtDurSec] = useState(0)
  const [ytNativeControls, setYtNativeControls] = useState(false)

  const iframeRef = useRef<HTMLIFrameElement | null>(null)
  const sentKeyRef = useRef('')
  const sentTokenRef = useRef(0)
  const lastSavedRef = useRef(0)
  const ytFailFallbackRef = useRef<string>('')

  const id = track ? trackKey(track) : ''
  const isFav = Boolean(id && favIds.has(id))

  // Determine active playback engine:
  // - 'native': Android foreground PlaybackService (direct audio OR resolved YouTube M4A!)
  // - 'embed':  YouTube official iframe embed (video mode OR audio-cover fallback)
  const wantAudio = hasDirectAudio || preferAudio
  const usingResolvedBgAudio = Boolean(
    !hasDirectAudio && wantAudio && track?.videoId && resolvedAudio && resolvedAudio.videoId === track.videoId
  )
  const engine: 'native' | 'embed' = hasDirectAudio || usingResolvedBgAudio ? 'native' : 'embed'
  const showVideoFrame = engine === 'embed' && !wantAudio

  // Reset per-track transient state when track changes
  useEffect(() => {
    if (!track) return
    setAdded('')
    setAudioFallbackNote(null)
    setYtPosSec(track.startSeconds ?? 0)
    setYtDurSec(track.durationSeconds ?? 0)
    setHandoffSec(track.startSeconds ?? 0)
    setDownloadedNow(Boolean(track.url && isDownloaded({ ...track, kind: 'audio' })))
    setPreferAudio(hasDirectAudio ? true : defaultAudioOnly)
    ytFailFallbackRef.current = ''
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
      audioUrl: track.url ?? null
    })
  }, [track, hasDirectAudio, defaultAudioOnly])

  // Isolated YouTube audio-only resolver when user wants Audio mode for a YouTube videoId.
  useEffect(() => {
    if (!track || hasDirectAudio || !wantAudio || !track.videoId || track.videoId.startsWith('pl:')) {
      setResolvingAudio(false)
      return
    }
    if (resolvedAudio && resolvedAudio.videoId === track.videoId) {
      setResolvingAudio(false)
      return
    }
    if (ytFailFallbackRef.current === track.videoId) {
      setResolvingAudio(false)
      return
    }
    let alive = true
    setResolvingAudio(true)
    setAudioFallbackNote(null)
    void resolveYouTubeAudio(track.videoId).then((res) => {
      if (!alive) return
      setResolvingAudio(false)
      if (res.ok && res.url) {
        setResolvedAudio({
          videoId: track.videoId!,
          url: res.url,
          ua: res.ua,
          durationSeconds: res.durationSeconds
        })
      } else {
        setResolvedAudio(null)
        setAudioFallbackNote(res.reason || 'شغّال بصوت التضمين — خلّي التطبيق مفتوح.')
      }
    })
    return () => {
      alive = false
    }
  }, [track, hasDirectAudio, wantAudio, resolvedAudio])

  // Start / stop native PlaybackService cleanly based on active engine.
  useEffect(() => {
    if (!track) return
    if (engine === 'embed') {
      native?.playerStop?.()
      sentKeyRef.current = ''
      setYtPlaying(true)
      return
    }
    if (!native?.playQueue && !native?.playQueueAt) {
      setUnavailable(true)
      return
    }

    const startMs = Math.max(0, Math.floor((handoffSec || track.startSeconds || 0) * 1000))

    // Case 1: Resolved background YouTube M4A audio stream for current lesson!
    if (usingResolvedBgAudio && resolvedAudio) {
      const key = `yt:${track.videoId}:${resolvedAudio.url.slice(-24)}:${Math.floor(startMs / 1000)}`
      if (sentKeyRef.current === key) return
      sentKeyRef.current = key
      const token = Date.now() + Math.floor(Math.random() * 1000)
      sentTokenRef.current = token
      const singleQueue = [
        {
          kind: 'audio',
          id: track.videoId,
          title: track.title,
          subtitle: track.subtitle,
          url: resolvedAudio.url,
          ua: resolvedAudio.ua ?? ''
        }
      ]
      if (native.playQueueAt) {
        native.playQueueAt(JSON.stringify(singleQueue), 0, token, startMs)
      } else {
        native.playQueue?.(JSON.stringify(singleQueue), 0)
      }
      return
    }

    // Case 2: Direct licensed audio queue (Quran recitations, Podcast RSS, offline files).
    const key = `direct:${index}:${queue.length}:${queue[0]?.url ?? ''}:${queue[index]?.url ?? ''}`
    if (sentKeyRef.current === key) return
    sentKeyRef.current = key
    const token = Date.now() + Math.floor(Math.random() * 1000)
    sentTokenRef.current = token
    const prepared = queue.map((entry) => {
      const asAudio: Track = { ...entry, kind: 'audio' }
      return entry.url && isDownloaded(asAudio) ? { ...asAudio, url: localPath(asAudio) ?? entry.url } : asAudio
    })
    if (native.playQueueAt) {
      native.playQueueAt(JSON.stringify(prepared), index, token, startMs)
    } else {
      native.playQueue?.(JSON.stringify(prepared), index)
    }
  }, [native, queue, index, track, engine, usingResolvedBgAudio, resolvedAudio, handoffSec])

  // Poll native PlaybackService snapshot with queueToken guard + auto-fallback if a resolved YT stream fails.
  useEffect(() => {
    if (engine !== 'native' || !native?.playerState) return
    const tick = (): void => {
      const raw = native.playerState?.()
      if (!raw) return
      try {
        const next = JSON.parse(raw) as NativeState
        if (sentTokenRef.current > 0 && next.token && next.token !== sentTokenRef.current) return
        // If a resolved YouTube audio URL errors out, invalidate cache and fall back cleanly to embed!
        if (usingResolvedBgAudio && next.error && track?.videoId) {
          ytFailFallbackRef.current = track.videoId
          native.invalidateAudioStream?.(track.videoId)
          setResolvedAudio(null)
          setAudioFallbackNote('اتحوّل تلقائيًا لصوت التضمين عشان يكمل التشغيل.')
          return
        }
        setState(next)
        if (next.speed) setSpeed(next.speed)
        if (
          !usingResolvedBgAudio &&
          typeof next.index === 'number' &&
          next.index !== index &&
          next.index >= 0 &&
          next.index < queue.length
        ) {
          onIndex(next.index)
        }
        if (track && next.position > 3000) {
          const now = Date.now()
          if (now - lastSavedRef.current > 4000) {
            lastSavedRef.current = now
            savePlaybackPosition({
              videoId: trackKey(track),
              title: track.title,
              channel: track.subtitle,
              seconds: Math.floor(next.position / 1000),
              durationSeconds: next.duration > 0 ? Math.floor(next.duration / 1000) : (track.durationSeconds ?? null),
              at: now,
              playlistId: track.playlistId ?? null,
              audioUrl: track.url ?? null
            })
          }
        }
        if (track && next.duration > 0 && next.position >= next.duration - 2000 && !next.playing) {
          clearPlaybackPosition(trackKey(track))
          if (usingResolvedBgAudio && index + 1 < queue.length) {
            onIndex(index + 1)
          }
        }
      } catch {
        // ignore transient half-read
      }
    }
    tick()
    const timer = window.setInterval(tick, 550)
    return () => window.clearInterval(timer)
  }, [native, index, onIndex, engine, usingResolvedBgAudio, queue.length, track])

  // YouTube IFrame postMessage telemetry: live position, duration, state, and exact resume!
  const embedStart = Math.max(0, Math.floor(handoffSec || track?.startSeconds || 0))
  const embedUrl =
    engine === 'embed' && !resolvingAudio
      ? track?.videoId && !track.videoId.startsWith('pl:')
        ? `https://www.youtube.com/embed/${encodeURIComponent(track.videoId)}?controls=${ytNativeControls ? 1 : 0}&enablejsapi=1&playsinline=1&rel=0&modestbranding=1&iv_load_policy=3&autoplay=1${
            track.playlistId ? `&list=${encodeURIComponent(track.playlistId)}` : ''
          }${embedStart > 3 ? `&start=${embedStart}` : ''}`
        : track?.playlistId
          ? `https://www.youtube.com/embed/videoseries?list=${encodeURIComponent(track.playlistId)}&controls=${ytNativeControls ? 1 : 0}&enablejsapi=1&playsinline=1&rel=0&modestbranding=1&iv_load_policy=3&autoplay=1`
          : null
      : null

  const postYt = useCallback((func: string, args: unknown[] = []): void => {
    try {
      iframeRef.current?.contentWindow?.postMessage(JSON.stringify({ event: 'command', func, args }), '*')
    } catch {
      // ignore
    }
  }, [])

  useEffect(() => {
    if (engine !== 'embed' || !embedUrl) return
    const onMessage = (event: MessageEvent): void => {
      if (typeof event.data !== 'string' || !event.data.startsWith('{')) return
      try {
        const msg = JSON.parse(event.data) as {
          event?: string
          info?: { currentTime?: number; duration?: number; playerState?: number }
        }
        if (msg.event === 'infoDelivery' && msg.info) {
          if (typeof msg.info.currentTime === 'number' && Number.isFinite(msg.info.currentTime)) {
            setYtPosSec(msg.info.currentTime)
            if (track && msg.info.currentTime > 3 && Date.now() - lastSavedRef.current > 4500) {
              lastSavedRef.current = Date.now()
              savePlaybackPosition({
                videoId: trackKey(track),
                title: track.title,
                channel: track.subtitle,
                seconds: Math.floor(msg.info.currentTime),
                durationSeconds:
                  typeof msg.info.duration === 'number' && msg.info.duration > 0
                    ? Math.floor(msg.info.duration)
                    : (track.durationSeconds ?? null),
                at: Date.now(),
                playlistId: track.playlistId ?? null,
                audioUrl: null
              })
            }
          }
          if (typeof msg.info.duration === 'number' && msg.info.duration > 0) {
            setYtDurSec(msg.info.duration)
          }
          if (typeof msg.info.playerState === 'number') {
            if (msg.info.playerState === 1) setYtPlaying(true)
            else if (msg.info.playerState === 2) setYtPlaying(false)
            else if (msg.info.playerState === 0) {
              setYtPlaying(false)
              if (track) clearPlaybackPosition(trackKey(track))
              if (index + 1 < queue.length) onIndex(index + 1)
            }
          }
        }
      } catch {
        // ignore non-YouTube postMessages
      }
    }
    window.addEventListener('message', onMessage)
    // Ask YouTube iframe to send infoDelivery ticks
    const ping = window.setInterval(() => {
      try {
        iframeRef.current?.contentWindow?.postMessage(JSON.stringify({ event: 'listening', id: 1 }), '*')
      } catch {
        // ignore
      }
    }, 1200)
    return () => {
      window.removeEventListener('message', onMessage)
      window.clearInterval(ping)
    }
  }, [engine, embedUrl, track, index, queue.length, onIndex])

  // Sleep timer for both engines.
  useEffect(() => {
    if (!sleepAt) return
    const idTimer = window.setInterval(() => {
      if (Date.now() >= sleepAt) {
        setSleepAt(null)
        setSleepMinutes(null)
        if (engine === 'embed') {
          postYt('pauseVideo')
          setYtPlaying(false)
        } else {
          native?.playerToggle?.()
        }
      }
    }, 1000)
    return () => window.clearInterval(idTimer)
  }, [sleepAt, engine, native, postYt])

  const playing = engine === 'embed' ? ytPlaying : (state?.playing ?? false)
  const positionSec = engine === 'embed' ? ytPosSec : (state?.position ?? 0) / 1000
  const durationSec =
    engine === 'embed'
      ? ytDurSec || track?.durationSeconds || 0
      : (state?.duration ?? 0) / 1000 || resolvedAudio?.durationSeconds || track?.durationSeconds || 0

  const switchAudioVideo = (nextAudio: boolean): void => {
    if (nextAudio === preferAudio || hasDirectAudio) return
    const currentSec = Math.floor(positionSec)
    setHandoffSec(currentSec)
    setPreferAudio(nextAudio)
  }

  const toggle = useCallback(() => {
    if (engine === 'embed') {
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
  }, [engine, ytPlaying, native, postYt])

  const seekSeconds = useCallback(
    (sec: number) => {
      const clamped = Math.max(0, durationSec > 0 ? Math.min(sec, durationSec) : sec)
      if (engine === 'embed') {
        setYtPosSec(clamped)
        postYt('seekTo', [clamped, true])
        return
      }
      native?.playerSeek?.(Math.floor(clamped * 1000))
    },
    [engine, durationSec, native, postYt]
  )

  const changeSpeed = useCallback(
    (value: number) => {
      setSpeed(value)
      if (engine === 'embed') {
        postYt('setPlaybackRate', [value])
      } else {
        native?.playerSpeed?.(value)
      }
    },
    [engine, native, postYt]
  )

  const applyVolume = useCallback(
    (nextVol: number, nextMuted: boolean) => {
      const clamped = Math.max(0, Math.min(1, nextVol))
      setVol(clamped)
      setMuted(nextMuted)
      const effective = nextMuted ? 0 : clamped
      native?.playerVolume?.(effective)
      if (engine === 'embed') {
        postYt(nextMuted || clamped === 0 ? 'mute' : 'unMute')
        postYt('setVolume', [Math.round(effective * 100)])
      }
      try {
        window.localStorage.setItem('sabil.volume', String(clamped))
      } catch {
        // ignore
      }
      if (onVolumeChange) {
        if (volSaveTimerRef.current) window.clearTimeout(volSaveTimerRef.current)
        volSaveTimerRef.current = window.setTimeout(() => {
          onVolumeChange(Number(clamped.toFixed(2)))
        }, 350)
      }
    },
    [engine, native, postYt, onVolumeChange]
  )

  const toggleMute = (): void => {
    if (muted || vol === 0) {
      applyVolume(vol === 0 ? lastNonZeroVolRef.current || 0.8 : vol, false)
    } else {
      applyVolume(vol, true)
    }
  }

  useEffect(() => {
    if (engine === 'native') {
      native?.playerVolume?.(muted ? 0 : vol)
    }
  }, [engine, native, muted, vol])

  const stepQueue = (delta: number): void => {
    if (engine === 'native' && !usingResolvedBgAudio && native) {
      if (delta > 0) native.playerNext?.()
      else native.playerPrevious?.()
      return
    }
    const next = index + delta
    if (next >= 0 && next < queue.length) {
      setHandoffSec(0)
      onIndex(next)
    }
  }

  const title = (engine === 'embed' ? track?.title : state?.title) || track?.title || ''
  const subtitle = (engine === 'embed' ? track?.subtitle : state?.subtitle) || track?.subtitle || ''
  const errorMessage = engine === 'native' && !usingResolvedBgAudio && state?.error ? state.error : null
  const isOffline = Boolean(track && track.url && (downloadedNow || track.url.startsWith('file://')))

  const modeBadge = isOffline
    ? 'أوفلاين'
    : hasDirectAudio
      ? 'صوت في الخلفية'
      : usingResolvedBgAudio
        ? 'صوت في الخلفية · شغّال والشاشة مقفولة'
        : resolvingAudio
          ? 'بيجهّز الصوت في الخلفية…'
          : wantAudio
            ? 'صوت التضمين'
            : 'فيديو'

  return (
    <>
      {minimized ? (
        <div className="m-mini-player" role="region" aria-label="المشغل المصغر">
          <button type="button" className="m-mini-main" onClick={onExpand}>
            <Thumb
              videoId={track?.videoId?.startsWith('rss:') ? null : track?.videoId}
              playlistId={track?.playlistId}
              title={title}
              subtitle={subtitle}
              size="cover"
            />
            <span className="m-mini-text">
              <span className="m-mini-title">{title}</span>
              <span className="m-mini-sub">
                {subtitle} · {wantAudio ? 'صوت' : 'فيديو'}
              </span>
            </span>
          </button>
          <button type="button" className="m-mini-btn play" onClick={toggle} aria-label={playing ? 'إيقاف' : 'تشغيل'}>
            {playing ? '❚❚' : '▶'}
          </button>
          <button type="button" className="m-mini-btn" onClick={onClose} aria-label="إغلاق المشغل">
            ✕
          </button>
        </div>
      ) : null}

      <div
        className={`m-player${minimized ? ' m-player-minimized' : ''}`}
        role="dialog"
        aria-label="المشغل"
        aria-hidden={minimized}
      >
        <div className="m-player-head">
          <button type="button" className="m-player-close" onClick={onMinimize} aria-label="تصغير المشغل" title="تصغير">
            ⌄
          </button>
          <div className="m-player-titles">
            <div className="m-player-title">{title}</div>
            <div className="m-player-sub">
              <span className="m-player-sub-text">{subtitle}</span>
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
          <button type="button" className="m-player-close" onClick={onClose} aria-label="إغلاق" title="إيقاف وإغلاق">
            ✕
          </button>
        </div>

        {canToggleVideo ? (
          <div className="m-mode-switch" role="group" aria-label="وضع التشغيل">
            <button
              type="button"
              className={`m-mode-btn${wantAudio ? ' active' : ''}`}
              onClick={() => switchAudioVideo(true)}
            >
              صوت بس
            </button>
            <button
              type="button"
              className={`m-mode-btn${!wantAudio ? ' active' : ''}`}
              onClick={() => switchAudioVideo(false)}
            >
              فيديو
            </button>
          </div>
        ) : null}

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

            {hasDirectAudio ? (
              isOffline ? (
                <span className="m-addnote">منزّل على الجهاز</span>
              ) : (
                <button
                  type="button"
                  className="m-download"
                  onClick={() => {
                    downloadTrack({ ...track, kind: 'audio' })
                    setAdded('بدأ التنزيل — تابعه من «المنزّل»')
                  }}
                >
                  نزّل أوفلاين
                </button>
              )
            ) : showVideoFrame ? (
              <button type="button" className="m-download" onClick={() => setYtNativeControls((v) => !v)}>
                {ytNativeControls ? 'إخفاء أزرار يوتيوب' : 'تحكم يوتيوب'}
              </button>
            ) : null}

            {queue.length > 1 ? (
              <button type="button" className="m-download" onClick={() => setShowQueue((v) => !v)}>
                القائمة (<Num>{pageNumber(queue.length)}</Num>)
              </button>
            ) : null}
          </div>
        ) : null}

        {added ? <p className="m-player-note">{added}</p> : null}
        {errorMessage ? <p className="m-player-note m-warn">{errorMessage}</p> : null}
        {audioFallbackNote && wantAudio && engine === 'embed' ? (
          <p className="m-player-note">{audioFallbackNote}</p>
        ) : null}

        {wantAudio ? (
          <div className="m-audio-stage">
            <div className="m-audio-cover">
              <Thumb
                videoId={track?.videoId?.startsWith('rss:') ? null : track?.videoId}
                playlistId={track?.playlistId}
                title={title}
                subtitle={subtitle}
                size="md"
              />
            </div>
            <div className="m-audio-caption">{title}</div>
            <div className="m-audio-author">{subtitle}</div>
            <span className="m-pill-gold">{modeBadge}</span>
          </div>
        ) : null}

        {engine === 'embed' && embedUrl ? (
          <div className={showVideoFrame ? 'm-video-box' : 'm-video-hidden'}>
            <iframe
              ref={iframeRef}
              className="m-video"
              src={embedUrl}
              title={title}
              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen"
              allowFullScreen
              onLoad={() => {
                try {
                  iframeRef.current?.contentWindow?.postMessage(JSON.stringify({ event: 'listening', id: 1 }), '*')
                  postYt(muted || vol === 0 ? 'mute' : 'unMute')
                  postYt('setVolume', [Math.round((muted ? 0 : vol) * 100)])
                } catch {
                  // ignore
                }
              }}
            />
          </div>
        ) : engine === 'embed' && !resolvingAudio ? (
          <p className="m-player-note m-warn">الدرس ده مش متاح للتشغيل دلوقتي.</p>
        ) : null}

        <input
          className="m-seek"
          type="range"
          min={0}
          max={Math.max(1, Math.floor(durationSec))}
          value={Math.min(Math.floor(positionSec), Math.max(1, Math.floor(durationSec)))}
          onChange={(event) => seekSeconds(Number(event.target.value))}
          aria-label="موضع التشغيل"
        />
        <div className="m-times">
          <span>
            <Num>{clockTime(positionSec)}</Num>
          </span>
          <span>
            {durationSec > 0 ? <Num>{clockTime(durationSec)}</Num> : resolvingAudio ? 'بيجهّز…' : <Num>٠:٠٠</Num>}
          </span>
        </div>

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
          <button
            type="button"
            className="m-round"
            onClick={() => seekSeconds(positionSec - 15)}
            aria-label="ارجع ١٥ ثانية"
          >
            ↺<Num>{toArabicDigits(15)}</Num>
          </button>
          <button type="button" className="m-play" onClick={toggle} aria-label={playing ? 'إيقاف' : 'تشغيل'}>
            {playing ? '❚❚' : '▶'}
          </button>
          <button
            type="button"
            className="m-round"
            onClick={() => seekSeconds(positionSec + 15)}
            aria-label="قدّم ١٥ ثانية"
          >
            <Num>{toArabicDigits(15)}</Num>↻
          </button>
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

        <div className="m-volume-row" role="group" aria-label="مستوى الصوت">
          <button
            type="button"
            className={`m-volume-btn${muted || vol === 0 ? ' muted' : ''}`}
            onClick={toggleMute}
            aria-label={muted || vol === 0 ? 'إلغاء الكتم' : 'كتم الصوت'}
          >
            {muted || vol === 0 ? '🔇' : vol < 0.5 ? '🔉' : '🔊'}
          </button>
          <input
            type="range"
            className="m-volume-slider"
            min={0}
            max={100}
            step={5}
            value={muted ? 0 : Math.round(vol * 100)}
            onChange={(e) => {
              const pct = Number(e.target.value)
              applyVolume(pct / 100, pct === 0)
            }}
            aria-label="مستوى الصوت"
          />
          <span className="m-volume-pct">
            <Num>{percentLabel(muted ? 0 : Math.round(vol * 100))}</Num>
          </span>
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
                    setHandoffSec(0)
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

        {unavailable && engine === 'native' ? (
          <p className="m-player-note">التشغيل الصوتي في الخلفية بيشتغل على جهاز أندرويد. دي معاينة للواجهة.</p>
        ) : null}

        {queue.length > 1 ? (
          <p className="m-player-note">
            <Num>{pageNumber((engine === 'native' && !usingResolvedBgAudio ? (state?.index ?? index) : index) + 1)}</Num>{' '}
            من <Num>{pageNumber(queue.length)}</Num>
          </p>
        ) : null}
      </div>
    </>
  )
}
