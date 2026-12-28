import { useCallback, useEffect, useRef, useState } from 'react'
import {
  addLessonNote,
  deleteLessonNote,
  loadLessonNotes,
  type LessonNote
} from '@core/src/shared/lesson-notes'
import { clockTime, count, pageNumber, percentLabel, speedLabel, toArabicDigits } from '@core/src/shared/numerals'
import { Num } from '@core/src/renderer/src/components/Num'
import Thumb from '@core/src/renderer/src/components/Thumb'
import type { PlaylistItem } from '@core/src/shared/playlists'
import { recordListenSeconds } from '@core/src/shared/stats'
import { dateKey } from '@core/src/shared/wird'
import { clearPlaybackPosition, savePlaybackPosition } from '../api'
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
  /** توقيت مدينة المستخدم: دقايق السماع بتتسجّل على يوم المدينة مش يوم الجهاز */
  cityTimeZone?: string
}

interface NativeState {
  title: string
  subtitle: string
  playing: boolean
  buffering?: boolean
  reconnecting?: boolean
  live?: boolean
  position: number
  duration: number
  speed: number
  index: number
  size: number
  token?: number
  error?: string
}

function directQueueKey(queue: Track[], idx: number): string {
  return `direct:${idx}:${queue.length}:${queue[0]?.url ?? ''}:${queue[idx]?.url ?? ''}`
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
 * - Direct audio tracks (Quran recitations, Archive.org courses, official Podcast RSS
 *   episodes, offline downloads) play directly in Android's foreground PlaybackService
 *   (MediaPlayer, lock-screen controls, exact resume, offline support).
 * - YouTube lessons/podcasts mount the official YouTube IFrame Player IMMEDIATELY
 *   (zero pre-extraction delay, zero 60s CDN cutoffs) with an instant 0ms «صوت بس / فيديو»
 *   toggle that keeps the same iframe alive without reloading or re-buffering:
 *     • In «صوت بس» mode: shows a clean audio cover card while keeping the embed at
 *       320x180 offscreen (never 1x1, so WebView/YouTube never throttles playback),
 *       requests low-bandwidth quality, and syncs lock-screen controls + screen-off
 *       background playback through SabilWebView & PlaybackService.
 *     • In «فيديو» mode: reveals the live video frame instantaneously at the exact second.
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
  onClose,
  cityTimeZone
}: Props): React.JSX.Element {
  const track = queue[index]
  const native = window.SabilNative
  const hasDirectAudio = Boolean(track && (track.kind === 'audio' || track.url))
  const canToggleVideo = Boolean(track && (track.videoId || track.playlistId) && !track.videoId?.startsWith('rss:'))

  const [preferAudio, setPreferAudio] = useState<boolean>(() => defaultAudioOnly)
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
  const [notesOpen, setNotesOpen] = useState(false)
  const [noteDraft, setNoteDraft] = useState('')
  const [noteStampSec, setNoteStampSec] = useState(0)
  const [trackNotes, setTrackNotes] = useState<LessonNote[]>([])

  const [ytPlaying, setYtPlaying] = useState(false)
  const [ytStarted, setYtStarted] = useState(false)
  const [ytPosSec, setYtPosSec] = useState(0)
  const [ytDurSec, setYtDurSec] = useState(0)
  const [ytNativeControls, setYtNativeControls] = useState(false)
  const [embedStalled, setEmbedStalled] = useState(false)
  const [embedRetryNonce, setEmbedRetryNonce] = useState(0)

  const iframeRef = useRef<HTMLIFrameElement | null>(null)
  const sentKeyRef = useRef('')
  const sentTokenRef = useRef(0)
  const lastSavedRef = useRef(0)
  const lastWebSyncRef = useRef(0)
  const userPausedRef = useRef(false)
  const ytStartedRef = useRef(false)
  const ytNudgeCountRef = useRef(0)
  const ytKickTimersRef = useRef<number[]>([])

  const id = track ? trackKey(track) : ''
  const isLiveRadio = id.startsWith('radio:') || Boolean(state?.live)
  const isFav = Boolean(id && favIds.has(id))

  const wantAudio = hasDirectAudio || preferAudio
  const engine: 'native' | 'embed' = hasDirectAudio ? 'native' : 'embed'
  const showVideoFrame = engine === 'embed' && !wantAudio
  const engineRef = useRef(engine)
  engineRef.current = engine
  const volRef = useRef(muted ? 0 : vol)
  volRef.current = muted ? 0 : vol

  const clearKickTimers = useCallback(() => {
    for (const t of ytKickTimersRef.current) window.clearTimeout(t)
    ytKickTimersRef.current = []
  }, [])

  // Reset per-track transient state when track changes
  useEffect(() => {
    if (!track) return
    clearKickTimers()
    setAdded('')
    setYtPlaying(false)
    setYtStarted(false)
    setEmbedStalled(false)
    setEmbedRetryNonce(0)
    setYtPosSec(track.startSeconds ?? 0)
    setYtDurSec(track.durationSeconds ?? 0)
    setDownloadedNow(Boolean(track.url && isDownloaded({ ...track, kind: 'audio' })))
    setPreferAudio(hasDirectAudio ? true : defaultAudioOnly)
    setTrackNotes(loadLessonNotes().filter((n) => n.videoId === trackKey(track)))
    setNotesOpen(false)
    setNoteDraft('')
    userPausedRef.current = false
    ytStartedRef.current = false
    ytNudgeCountRef.current = 0
    void window.sabil
      .playlists()
      .then((pl: Array<{ id: string; name: string }>) => setLists(pl ?? []))
      .catch(() => undefined)
    const keyNow = trackKey(track)
    if (!keyNow.startsWith('radio:')) {
      savePlaybackPosition({
        videoId: keyNow,
        title: track.title,
        channel: track.subtitle,
        seconds: Math.max(4, track.startSeconds ?? 4),
        durationSeconds: track.durationSeconds ?? null,
        at: Date.now(),
        playlistId: track.playlistId ?? null,
        audioUrl: track.url ?? null
      })
    }
  }, [track, hasDirectAudio, defaultAudioOnly, clearKickTimers])

  // Start / stop native PlaybackService for direct licensed audio queues.
  useEffect(() => {
    if (!track) return
    if (engine === 'embed') {
      sentKeyRef.current = ''
      return
    }
    if (!native?.playQueue && !native?.playQueueAt && !native?.playQueueWithVolume) {
      setUnavailable(true)
      return
    }
    const key = directQueueKey(queue, index)
    if (sentKeyRef.current === key) return
    sentKeyRef.current = key
    const startMs = trackKey(track).startsWith('radio:') ? 0 : Math.max(0, Math.floor((track.startSeconds ?? 0) * 1000))
    const token = Date.now() + Math.floor(Math.random() * 1000)
    sentTokenRef.current = token
    const prepared = queue.map((entry) => {
      const asAudio: Track = { ...entry, kind: 'audio' }
      const entryId = trackKey(entry)
      const isEntryLive = entryId.startsWith('radio:')
      const resolvedUrl = !isEntryLive && entry.url && isDownloaded(asAudio) ? (localPath(asAudio) ?? entry.url) : entry.url
      return { ...asAudio, id: entryId, url: resolvedUrl, live: isEntryLive }
    })
    if (native.playQueueWithVolume) {
      native.playQueueWithVolume(JSON.stringify(prepared), index, token, startMs, volRef.current)
    } else if (native.playQueueAt) {
      native.playQueueAt(JSON.stringify(prepared), index, token, startMs)
    } else {
      native.playQueue?.(JSON.stringify(prepared), index)
    }
  }, [native, queue, index, track, engine])

  // Clear background web-media notification cleanly when Player unmounts.
  useEffect(() => {
    return () => {
      clearKickTimers()
      if (engineRef.current === 'embed') {
        native?.webMediaStop?.()
      }
    }
  }, [native, clearKickTimers])

  // Poll native PlaybackService snapshot for direct audio queues.
  useEffect(() => {
    if (engine !== 'native' || !native?.playerState) return
    const tick = (): void => {
      const raw = native.playerState?.()
      if (!raw) return
      try {
        const next = JSON.parse(raw) as NativeState
        if (sentTokenRef.current > 0 && next.token && next.token !== sentTokenRef.current) return
        setState(next)
        if (next.speed && !next.live) setSpeed(next.speed)
        if (typeof next.index === 'number' && next.index !== index && next.index >= 0 && next.index < queue.length) {
          // Record the service's new index BEFORE updating React state so the play effect never restarts the track!
          sentKeyRef.current = directQueueKey(queue, next.index)
          onIndex(next.index)
        }
        if (track && next.position > 3000 && !next.live && !trackKey(track).startsWith('radio:')) {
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
        }
      } catch {
        // ignore transient half-read
      }
    }
    tick()
    const timer = window.setInterval(tick, 550)
    return () => window.clearInterval(timer)
  }, [native, index, onIndex, engine, queue.length, track])

  // Official YouTube IFrame URL — NEVER depends on `preferAudio` so toggling صوت بس ↔ فيديو is 0ms instant!
  const embedStart = Math.max(0, Math.floor(track?.startSeconds ?? 0))
  const originParam =
    typeof window !== 'undefined' && window.location.protocol === 'https:'
      ? `&origin=${encodeURIComponent(window.location.origin)}`
      : ''
  const embedUrl =
    engine === 'embed'
      ? track?.videoId && !track.videoId.startsWith('pl:')
        ? `https://www.youtube.com/embed/${encodeURIComponent(track.videoId)}?controls=${ytNativeControls ? 1 : 0}&enablejsapi=1&playsinline=1&rel=0&modestbranding=1&iv_load_policy=3&autoplay=1${originParam}${
            track.playlistId ? `&list=${encodeURIComponent(track.playlistId)}` : ''
          }${embedStart > 3 ? `&start=${embedStart}` : ''}`
        : track?.playlistId
          ? `https://www.youtube.com/embed/videoseries?list=${encodeURIComponent(track.playlistId)}&controls=${ytNativeControls ? 1 : 0}&enablejsapi=1&playsinline=1&rel=0&modestbranding=1&iv_load_policy=3&autoplay=1${originParam}`
          : null
      : null

  const postYt = useCallback((func: string, args: unknown[] = []): void => {
    try {
      iframeRef.current?.contentWindow?.postMessage(JSON.stringify({ event: 'command', func, args }), '*')
    } catch {
      // ignore
    }
  }, [])

  // 12-second startup watchdog for YouTube embed — never leave the user staring at a silent spinner!
  useEffect(() => {
    if (engine !== 'embed' || !embedUrl || ytStarted) {
      setEmbedStalled(false)
      return
    }
    const watchdog = window.setTimeout(() => {
      if (!ytStartedRef.current && !userPausedRef.current) {
        setEmbedStalled(true)
      }
    }, 12_000)
    return () => window.clearTimeout(watchdog)
  }, [engine, embedUrl, ytStarted, embedRetryNonce])

  // YouTube IFrame postMessage telemetry: live position, duration, state, and exact resume!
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
            if (msg.info.currentTime > 0.3 && !ytStartedRef.current) {
              ytStartedRef.current = true
              setYtStarted(true)
              setEmbedStalled(false)
            }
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
            if (msg.info.playerState === 1) {
              ytStartedRef.current = true
              ytNudgeCountRef.current = 3
              setYtStarted(true)
              setYtPlaying(true)
              setEmbedStalled(false)
            } else if (msg.info.playerState === 2) {
              setYtPlaying(false)
            } else if (
              (msg.info.playerState === -1 || msg.info.playerState === 5) &&
              !userPausedRef.current &&
              ytNudgeCountRef.current < 3
            ) {
              ytNudgeCountRef.current += 1
              postYt('playVideo')
            } else if (msg.info.playerState === 0) {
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
    const ping = window.setInterval(() => {
      try {
        iframeRef.current?.contentWindow?.postMessage(JSON.stringify({ event: 'listening', id: 1 }), '*')
      } catch {
        // ignore
      }
    }, 1000)
    return () => {
      window.removeEventListener('message', onMessage)
      window.clearInterval(ping)
    }
  }, [engine, embedUrl, track, index, queue.length, onIndex, postYt])

  const playing = engine === 'embed' ? ytPlaying : (state?.playing ?? false)
  // Record active listening time for the local 28-day Worship & Learning Insights dashboard.
  useEffect(() => {
    if (!playing) return
    const timer = window.setInterval(
      () => recordListenSeconds(dateKey(new Date(), cityTimeZone), 15),
      15_000
    )
    return () => window.clearInterval(timer)
  }, [playing, cityTimeZone])
  const positionSec = engine === 'embed' ? ytPosSec : (state?.position ?? 0) / 1000
  const durationSec =
    engine === 'embed'
      ? ytDurSec || track?.durationSeconds || 0
      : (state?.duration ?? 0) / 1000 || track?.durationSeconds || 0

  const title = (engine === 'embed' ? track?.title : state?.title) || track?.title || ''
  const subtitle = (engine === 'embed' ? track?.subtitle : state?.subtitle) || track?.subtitle || ''

  // Sync YouTube embed playback state into Android PlaybackService (lock-screen controls + screen-off audio!).
  useEffect(() => {
    if (engine !== 'embed' || !track || !ytStarted || !native?.webMediaState) return
    native.webMediaState(title, subtitle, ytPlaying, Math.floor(ytPosSec * 1000), Math.floor(durationSec * 1000), speed)
    lastWebSyncRef.current = Date.now()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [engine, track, ytStarted, native, title, subtitle, ytPlaying, durationSec, speed])

  // Periodic position sync for lock-screen scrubber while YouTube audio plays.
  useEffect(() => {
    if (engine !== 'embed' || !ytPlaying || !native?.webMediaState) return
    const now = Date.now()
    if (now - lastWebSyncRef.current < 5000) return
    lastWebSyncRef.current = now
    native.webMediaState(title, subtitle, true, Math.floor(ytPosSec * 1000), Math.floor(durationSec * 1000), speed)
  }, [engine, ytPlaying, ytPosSec, durationSec, title, subtitle, speed, native])

  // Instant 0ms switch between صوت بس and فيديو (zero reload!).
  const switchAudioVideo = (nextAudio: boolean): void => {
    if (nextAudio === preferAudio || hasDirectAudio) return
    setPreferAudio(nextAudio)
  }

  const toggle = useCallback(() => {
    if (engine === 'embed') {
      if (ytPlaying) {
        userPausedRef.current = true
        postYt('pauseVideo')
        setYtPlaying(false)
      } else {
        userPausedRef.current = false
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

  const stepQueue = useCallback(
    (delta: number): void => {
      if (engine === 'native' && native) {
        if (delta > 0) native.playerNext?.()
        else native.playerPrevious?.()
        return
      }
      const next = index + delta
      if (next >= 0 && next < queue.length) {
        onIndex(next)
      }
    },
    [engine, native, index, queue.length, onIndex]
  )

  // Handle lock-screen notification, Bluetooth, phone-call & headphone-unplug commands for YouTube audio!
  useEffect(() => {
    if (engine !== 'embed') {
      window.__sabilWebMediaCmd = null
      return
    }
    window.__sabilWebMediaCmd = (cmd: string, arg?: number) => {
      if (cmd === 'play') {
        userPausedRef.current = false
        postYt('playVideo')
        setYtPlaying(true)
      } else if (cmd === 'pause') {
        userPausedRef.current = true
        postYt('pauseVideo')
        setYtPlaying(false)
      } else if (cmd === 'toggle') {
        toggle()
      } else if (cmd === 'next') {
        stepQueue(1)
      } else if (cmd === 'prev') {
        stepQueue(-1)
      } else if (cmd === 'seek' && typeof arg === 'number' && Number.isFinite(arg)) {
        seekSeconds(arg / 1000)
      } else if (cmd === 'stop') {
        onClose()
      }
    }
    return () => {
      window.__sabilWebMediaCmd = null
    }
  }, [engine, postYt, toggle, stepQueue, seekSeconds, onClose])

  // Sleep timer for both engines.
  useEffect(() => {
    if (!sleepAt) return
    const idTimer = window.setInterval(() => {
      if (Date.now() >= sleepAt) {
        setSleepAt(null)
        setSleepMinutes(null)
        if (engine === 'embed') {
          userPausedRef.current = true
          postYt('pauseVideo')
          setYtPlaying(false)
        } else {
          native?.playerToggle?.()
        }
      }
    }, 1000)
    return () => window.clearInterval(idTimer)
  }, [sleepAt, engine, native, postYt])

  const errorMessage = engine === 'native' && state?.error ? state.error : null
  const isOffline = Boolean(track && track.url && !isLiveRadio && (downloadedNow || track.url.startsWith('file://')))

  const modeBadge = isOffline
    ? 'أوفلاين'
    : engine === 'native' && state?.reconnecting
      ? 'جاري إعادة الاتصال بالبث…'
      : engine === 'native' && state?.buffering
        ? isLiveRadio
          ? 'جاري الاتصال بالبث…'
          : 'جاري التحميل…'
        : isLiveRadio
          ? 'بث مباشر · شغّال في الخلفية'
          : hasDirectAudio
            ? 'صوت في الخلفية'
            : wantAudio
              ? ytStarted
                ? 'صوت بس · شغّال في الخلفية'
                : 'بيشغّل الصوت…'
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

            {hasDirectAudio && !isLiveRadio ? (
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

            <button
              type="button"
              className="m-download"
              onClick={() => {
                if (!notesOpen) setNoteStampSec(Math.floor(positionSec))
                setNotesOpen((v) => !v)
              }}
            >
              + فائدة{trackNotes.length > 0 ? ` (${toArabicDigits(trackNotes.length)})` : ''}
            </button>

            {queue.length > 1 ? (
              <button type="button" className="m-download" onClick={() => setShowQueue((v) => !v)}>
                القائمة (<Num>{pageNumber(queue.length)}</Num>)
              </button>
            ) : null}
          </div>
        ) : null}

        {added ? <p className="m-player-note">{added}</p> : null}
        {notesOpen && track ? (
          <div className="m-note-box">
            <div className="m-note-head">
              <span>
                فائدة عند <Num>{clockTime(noteStampSec)}</Num>
              </span>
              <button type="button" className="m-download" onClick={() => setNotesOpen(false)}>
                إخفاء
              </button>
            </div>
            <div className="m-note-compose">
              <input
                className="m-note-input"
                value={noteDraft}
                placeholder="اكتب فائدة سمعتها هنا…"
                onChange={(e) => setNoteDraft(e.target.value)}
              />
              <button
                type="button"
                className="m-download"
                disabled={!noteDraft.trim()}
                onClick={() => {
                  const key = trackKey(track)
                  const all = addLessonNote({
                    videoId: key,
                    playlistId: track.playlistId ?? null,
                    audioUrl: track.url ?? null,
                    title: track.title,
                    channel: track.subtitle,
                    seconds: noteStampSec,
                    text: noteDraft
                  })
                  setTrackNotes(all.filter((n) => n.videoId === key))
                  setNoteDraft('')
                  setAdded('اتحفظت الفائدة في «قوائمي ← فوائدي»')
                }}
              >
                احفظ
              </button>
            </div>
            {trackNotes.length > 0 ? (
              <ul className="m-queue-list">
                {trackNotes.map((entry) => (
                  <li key={entry.id}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                      <button type="button" style={{ flex: 1 }} onClick={() => seekSeconds(entry.seconds)}>
                        <span className="m-pill-gold">
                          <Num>{clockTime(entry.seconds)}</Num>
                        </span>
                        <span className="m-queue-title">{entry.text}</span>
                      </button>
                      <button
                        type="button"
                        className="m-download"
                        onClick={() => {
                          const key = trackKey(track)
                          setTrackNotes(deleteLessonNote(entry.id).filter((n) => n.videoId === key))
                        }}
                      >
                        ✕
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            ) : null}
          </div>
        ) : null}
        {errorMessage ? <p className="m-player-note m-warn">{errorMessage}</p> : null}

        {embedStalled && engine === 'embed' ? (
          <div className="m-player-note m-warn">
            <div>المشغّل متأخر شوية في التحميل — اتأكد من النت أو جرّب:</div>
            <div className="m-addrow" style={{ justifyContent: 'center', marginTop: 8 }}>
              <button
                type="button"
                className="m-download"
                onClick={() => {
                  setEmbedStalled(false)
                  ytStartedRef.current = false
                  ytNudgeCountRef.current = 0
                  setEmbedRetryNonce((n) => n + 1)
                }}
              >
                إعادة المحاولة
              </button>
              <button
                type="button"
                className="m-download"
                onClick={() => {
                  setEmbedStalled(false)
                  setPreferAudio(false)
                  setYtNativeControls(true)
                }}
              >
                إظهار مشغّل يوتيوب
              </button>
            </div>
          </div>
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
              key={`${embedUrl}#${embedRetryNonce}`}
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
                  if (speed !== 1) postYt('setPlaybackRate', [speed])
                  if (!userPausedRef.current) {
                    postYt('playVideo')
                    clearKickTimers()
                    ytKickTimersRef.current = [
                      window.setTimeout(() => {
                        if (!ytStartedRef.current && !userPausedRef.current) postYt('playVideo')
                      }, 700),
                      window.setTimeout(() => {
                        if (!ytStartedRef.current && !userPausedRef.current) postYt('playVideo')
                      }, 1800)
                    ]
                  }
                } catch {
                  // ignore
                }
              }}
            />
          </div>
        ) : engine === 'embed' ? (
          <p className="m-player-note m-warn">الدرس ده مش متاح للتشغيل دلوقتي.</p>
        ) : null}

        {isLiveRadio ? (
          <div className="radio-live-badge" style={{ margin: '10px auto 4px' }}>
            <span className="radio-live-dot" aria-hidden="true" />
            <span>
              {state?.reconnecting
                ? 'جاري إعادة الاتصال بالبث المباشر…'
                : state?.buffering
                  ? 'جاري الاتصال بالإذاعة…'
                  : 'بث إذاعي مباشر'}
            </span>
          </div>
        ) : (
          <>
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
              <span>{durationSec > 0 ? <Num>{clockTime(durationSec)}</Num> : <Num>٠:٠٠</Num>}</span>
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
          {!isLiveRadio ? (
            <button
              type="button"
              className="m-round"
              onClick={() => seekSeconds(positionSec - 15)}
              aria-label="ارجع ١٥ ثانية"
            >
              ↺<Num>{toArabicDigits(15)}</Num>
            </button>
          ) : null}
          <button type="button" className="m-play" onClick={toggle} aria-label={playing ? 'إيقاف' : 'تشغيل'}>
            {playing ? '❚❚' : '▶'}
          </button>
          {!isLiveRadio ? (
            <button
              type="button"
              className="m-round"
              onClick={() => seekSeconds(positionSec + 15)}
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
          {!isLiveRadio
            ? SPEEDS.map((value) => (
                <button
                  key={value}
                  type="button"
                  className={`m-speed${speed === value ? ' active' : ''}`}
                  onClick={() => changeSpeed(value)}
                >
                  <Num>{speedLabel(value)}</Num>×
                </button>
              ))
            : null}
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

        {unavailable && engine === 'native' ? (
          <p className="m-player-note">التشغيل الصوتي في الخلفية بيشتغل على جهاز أندرويد. دي معاينة للواجهة.</p>
        ) : null}

        {queue.length > 1 ? (
          <p className="m-player-note">
            <Num>{pageNumber((engine === 'native' ? (state?.index ?? index) : index) + 1)}</Num> من{' '}
            <Num>{pageNumber(queue.length)}</Num>
          </p>
        ) : null}
      </div>
    </>
  )
}
