import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { PlaylistItem } from '@core/src/shared/playlists'
import type { AdhkarCategory, AppState, Channel, DuaCategory, LibraryBookId, PlaybackPosition, Settings, WirdDay } from '@core/src/shared/types'
import seriesData from '@core/src/shared/content/series.json'
import { loadWorshipStore } from '@core/src/shared/worship'
import { cityTimeZoneFor } from '@core/src/shared/prayer'
import { syncDeviceAlarms } from '@core/src/renderer/src/lib/adhan-engine'
import Adhkari from '@core/src/renderer/src/components/Adhkari'
import Duas from '@core/src/renderer/src/components/Duas'
import ErrorBoundary from '@core/src/renderer/src/components/ErrorBoundary'
import Home from '@core/src/renderer/src/components/Home'
import Ibtihalat from '@core/src/renderer/src/components/Ibtihalat'
import KhatmaScreen from '@core/src/renderer/src/components/Khatma'
import Landing from '@core/src/renderer/src/components/Landing'
import Library from '@core/src/renderer/src/components/Library'
import Logo from '@core/src/renderer/src/components/Logo'
import Mushaf from '@core/src/renderer/src/components/Mushaf'
import { Ltr } from '@core/src/renderer/src/components/Num'
import type { Track as DesktopTrack } from '@core/src/renderer/src/components/Player'
import Radio from '@core/src/renderer/src/components/Radio'
import Salati from '@core/src/renderer/src/components/Salati'
import Search from '@core/src/renderer/src/components/Search'
import { loadPositions } from './api'
import Player from './player/Player'
import { RECITERS, suraQueue } from './player/queue'
import type { Track } from './player/types'
import Downloads from './screens/Downloads'
import Lessons from './screens/Lessons'
import Playlists from './screens/Playlists'
import Recitations from './screens/Recitations'
import SettingsScreen from './screens/Settings'
import { copyToClipboard } from './storage'

type Tab =
  | 'home'
  | 'salati'
  | 'mushaf'
  | 'radio'
  | 'ibtihalat'
  | 'lessons'
  | 'recitations'
  | 'wird'
  | 'adhkar'
  | 'playlists'
  | 'khatma'
  | 'duas'
  | 'library'
  | 'downloads'
  | 'settings'

type SalatiSub = 'tracker' | 'qibla' | 'report' | 'history' | 'adhan'
const VALID_SALATI_SUBS = new Set<string>(['tracker', 'qibla', 'report', 'history', 'adhan'])

interface Section {
  id: Tab
  label: string
}

/** Every single section is built and ready — zero placeholders. */
const SECTIONS: Section[] = [
  { id: 'home', label: 'الرئيسية' },
  { id: 'salati', label: 'صلاتي' },
  { id: 'mushaf', label: 'المصحف' },
  { id: 'radio', label: 'إذاعة القرآن' },
  { id: 'ibtihalat', label: 'ابتهالات' },
  { id: 'lessons', label: 'بودكاست' },
  { id: 'recitations', label: 'تلاوات' },
  { id: 'wird', label: 'وردي' },
  { id: 'adhkar', label: 'أذكاري' },
  { id: 'playlists', label: 'قوائمي' },
  { id: 'khatma', label: 'ختمة' },
  { id: 'duas', label: 'دعاء' },
  { id: 'library', label: 'المكتبة' },
  { id: 'downloads', label: 'المنزّل' },
  { id: 'settings', label: 'الإعدادات' }
]

const VALID_TABS = new Set<string>(SECTIONS.map((s) => s.id))

function desktopTrackToMobile(t: DesktopTrack): Track {
  const startSeconds = typeof t.startSeconds === 'number' && t.startSeconds > 0 ? t.startSeconds : undefined
  if (t.audioUrl) {
    return {
      kind: 'audio',
      id: t.videoId,
      title: t.title,
      subtitle: t.channel ?? 'تلاوة',
      url: t.audioUrl,
      durationSeconds: t.durationSeconds,
      startSeconds
    }
  }
  const isPlaylistOnly = t.videoId.startsWith('pl:')
  return {
    kind: 'video',
    id: t.videoId,
    videoId: isPlaylistOnly ? undefined : t.videoId,
    playlistId: t.playlistId ?? (isPlaylistOnly ? t.videoId.slice(3) : undefined),
    title: t.title,
    subtitle: t.channel ?? 'درس',
    durationSeconds: t.durationSeconds,
    startSeconds
  }
}

export default function App(): React.JSX.Element {
  const [state, setState] = useState<AppState | null>(null)
  const [bootError, setBootError] = useState<string | null>(null)
  const [wird, setWird] = useState<WirdDay | null>(null)
  const [duas, setDuas] = useState<DuaCategory[]>([])
  const [adhkar, setAdhkar] = useState<AdhkarCategory[]>([])
  const [favorites, setFavorites] = useState<PlaylistItem[]>([])
  const [recent, setRecent] = useState<PlaybackPosition[]>([])
  const [startPage, setStartPage] = useState<number | null>(() => {
    const raw = Number(new URLSearchParams(window.location.search).get('page'))
    return Number.isFinite(raw) && raw >= 1 && raw <= 604 ? Math.round(raw) : null
  })
  const [adhanRinging, setAdhanRinging] = useState(() => Boolean(window.SabilNative?.isAdhanRinging?.()))

  const [tab, setTab] = useState<Tab>(() => {
    const asked = new URLSearchParams(window.location.search).get('tab')
    if (asked === 'about') return 'settings'
    return asked && VALID_TABS.has(asked) ? (asked as Tab) : 'home'
  })
  // الفئة اللي تتفتح في الأذكار لما تيجي من تاب تاني (بعد الصلاة من صلاتي، أو من الرئيسية)
  const [adhkarCategory, setAdhkarCategory] = useState<string | null>(null)
  const [salatiSubTab, setSalatiSubTab] = useState<SalatiSub | undefined>(() => {
    const sub = new URLSearchParams(window.location.search).get('sub')
    return sub && VALID_SALATI_SUBS.has(sub) ? (sub as SalatiSub) : undefined
  })
  // رابط زي sabil://library?book=qisas-anbiya بيفتح الكتاب على طول بدل ما المكتبة
  // تبدأ بالبخاري. المكتبة نفسها اللي بتتحقق من الاسم، فالجاي هنا مجرد نص.
  const [libraryBook, setLibraryBook] = useState<string | null>(() =>
    new URLSearchParams(window.location.search).get('book')
  )
  const [queue, setQueue] = useState<Track[]>([])
  const [playing, setPlaying] = useState(0)
  const [playerMinimized, setPlayerMinimized] = useState(false)
  const [searchOpen, setSearchOpen] = useState(false)
  const [focusDuaCat, setFocusDuaCat] = useState<string | null>(null)
  const [drawer, setDrawer] = useState(() => new URLSearchParams(window.location.search).get('drawer') === '1')
  const [toast, setToast] = useState<string | null>(null)
  const [updateInfo, setUpdateInfo] = useState<{
    status: 'idle' | 'checking' | 'available' | 'latest' | 'error'
    version?: string
    message?: string
  }>({ status: 'idle' })
  const touch = useRef<{ x: number; y: number } | null>(null)

  useEffect(() => {
    window.__sabilUpdateStatus = (raw: string) => {
      try {
        const parsed = JSON.parse(raw) as { status?: string; version?: string; message?: string }
        if (parsed.status === 'available' || parsed.status === 'latest' || parsed.status === 'error') {
          setUpdateInfo({ status: parsed.status, version: parsed.version, message: parsed.message })
        }
      } catch {
        setUpdateInfo({ status: 'error', message: 'تعذر قراءة حالة التحديث.' })
      }
    }
    try {
      window.SabilNative?.checkUpdateQuiet?.()
    } catch {
      // silent background check
    }
    return () => {
      window.__sabilUpdateStatus = null
    }
  }, [])

  const checkUpdatesFromDrawer = (): void => {
    if (!window.SabilNative?.checkUpdate) {
      setUpdateInfo({ status: 'latest' })
      return
    }
    setUpdateInfo({ status: 'checking' })
    try {
      window.SabilNative.checkUpdate()
    } catch {
      setUpdateInfo({ status: 'error', message: 'تعذر التحقق من التحديث.' })
    }
  }

  const installUpdateFromDrawer = (): void => {
    try {
      if (window.SabilNative?.installUpdate) {
        window.SabilNative.installUpdate()
      } else {
        window.SabilNative?.checkUpdate?.()
      }
    } catch {
      setUpdateInfo({ status: 'error', message: 'تعذر بدء تنزيل التحديث.' })
    }
  }

  const refreshRecent = useCallback(() => {
    setRecent(loadPositions())
  }, [])

  const loadBoot = useCallback(async () => {
    setBootError(null)
    try {
      const [next, day, categories, adhkarCats, favs] = await Promise.all([
        window.sabil.state() as Promise<AppState>,
        window.sabil.wird() as Promise<WirdDay>,
        window.sabil.duas() as Promise<DuaCategory[]>,
        window.sabil.adhkar(),
        window.sabil.favorites() as Promise<PlaylistItem[]>
      ])
      setState(next)
      setWird(day)
      setDuas(categories)
      setAdhkar(adhkarCats ?? [])
      setFavorites(favs ?? [])
      setRecent(loadPositions())
    } catch (err) {
      setBootError(err instanceof Error ? err.message : 'حصلت مشكلة في فتح التطبيق.')
    }
  }, [])

  useEffect(() => {
    void loadBoot()
  }, [loadBoot])

  useEffect(() => {
    window.SabilNative?.setDrawerOpen?.(drawer)
  }, [drawer])

  useEffect(() => {
    window.SabilNative?.setPlayerExpanded?.(queue.length > 0 && !playerMinimized)
  }, [queue.length, playerMinimized])

  // Keep Android screen awake automatically while reading the Mushaf!
  useEffect(() => {
    window.SabilNative?.setKeepScreenOn?.(tab === 'mushaf')
    return () => {
      window.SabilNative?.setKeepScreenOn?.(false)
    }
  }, [tab])

  useEffect(() => {
    window.__sabilCloseDrawer = () => setDrawer(false)
    window.__sabilMinimizePlayer = () => setPlayerMinimized(true)
    window.__sabilNavigate = (query: string) => {
      try {
        const params = new URLSearchParams(query)
        const nextTab = params.get('tab')
        const nextSub = params.get('sub')
        const nextPage = Number(params.get('page'))
        const nextBook = params.get('book')
        if (nextBook) setLibraryBook(nextBook)
        if (Number.isFinite(nextPage) && nextPage >= 1 && nextPage <= 604) {
          setStartPage(Math.round(nextPage))
        }
        if (nextSub && VALID_SALATI_SUBS.has(nextSub)) {
          setSalatiSubTab(nextSub as SalatiSub)
        }
        if (nextTab && VALID_TABS.has(nextTab)) {
          setDrawer(false)
          setTab(nextTab as Tab)
        }
      } catch {
        // ignore
      }
    }
    return () => {
      window.__sabilCloseDrawer = null
      window.__sabilMinimizePlayer = null
      window.__sabilNavigate = null
    }
  }, [])

  // Sync exact 48h offline Adhan & prayer reminders with Android AlarmManager whenever settings load or change
  useEffect(() => {
    if (!state?.settings) return
    syncDeviceAlarms(state.settings, loadWorshipStore())
  }, [state?.settings])

  // Watch native Adhan ringing state so a clear Stop banner appears on ANY screen if opened while ringing
  useEffect(() => {
    const check = (): void => setAdhanRinging(Boolean(window.SabilNative?.isAdhanRinging?.()))
    const id = window.setInterval(check, 2000)
    return () => window.clearInterval(id)
  }, [])

  const say = useCallback((message: string) => {
    setToast(message)
    window.setTimeout(() => setToast(null), 2400)
  }, [])

  const patchSettings = useCallback(async (patch: Partial<Settings>) => {
    const next = (await window.sabil.updateSettings(patch)) as Settings
    setState((prev) => (prev ? { ...prev, settings: next } : prev))
  }, [])

  const setChannels = useCallback((channels: Channel[]) => {
    setState((prev) => (prev ? { ...prev, channels } : prev))
  }, [])

  const favIds = useMemo(() => new Set(favorites.map((item) => item.videoId)), [favorites])

  const toggleFavorite = useCallback(async (item: PlaylistItem) => {
    try {
      const res = (await window.sabil.favoriteToggle(item)) as { favorites: PlaylistItem[] }
      setFavorites(res.favorites ?? [])
    } catch {
      // ignore
    }
  }, [])

  const toggleFavouriteReciter = useCallback(
    (id: string) => {
      const currentFavs = state?.settings.favouriteReciters ?? []
      const next = currentFavs.includes(id) ? currentFavs.filter((x) => x !== id) : [...currentFavs, id]
      void patchSettings({ favouriteReciters: next })
    },
    [state?.settings.favouriteReciters, patchSettings]
  )

  const share = useCallback(async () => {
    if (!wird) return
    const text = `${wird.verse.text}\n\n${wird.verse.ref}\n— سبيل`
    try {
      if (navigator.share) {
        await navigator.share({ text })
        return
      }
    } catch {
      // user cancelled or unsupported
    }
    const ok = await copyToClipboard(text)
    say(ok ? 'اتنسخ الورد' : 'مقدرناش ننسخ النص على الجهاز ده')
  }, [wird, say])

  const play = useCallback(
    (tracks: Track[], at = 0) => {
      if (tracks.length === 0) return
      setQueue(tracks)
      setPlaying(Math.max(0, Math.min(at, tracks.length - 1)))
      setPlayerMinimized(false)
      window.setTimeout(refreshRecent, 1200)
    },
    [refreshRecent]
  )

  const playDesktopTrack = useCallback(
    (track: DesktopTrack) => {
      play([desktopTrackToMobile(track)], 0)
    },
    [play]
  )

  const playDesktopQueue = useCallback(
    (tracks: DesktopTrack[], at = 0) => {
      play(tracks.map(desktopTrackToMobile), at)
    },
    [play]
  )

  // Support launch query ?play=0 (audio) or ?play=video:<playlistId> (lesson) for device checks.
  useEffect(() => {
    const asked = new URLSearchParams(window.location.search).get('play')
    if (asked === null) return
    if (asked.startsWith('video:')) {
      const playlistId = asked.slice('video:'.length)
      const entry = (seriesData.series as Array<{ playlistId: string; title: string; author: string }>).find(
        (series) => series.playlistId === playlistId
      )
      play(
        [
          {
            kind: 'video',
            id: `pl:${playlistId}`,
            title: entry?.title ?? 'سلسلة',
            subtitle: entry?.author ?? 'درس',
            playlistId
          }
        ],
        0
      )
      return
    }
    const reciter = RECITERS[Number(asked) || 0]
    if (!reciter) return
    play(suraQueue(reciter), 0)
  }, [play])

  const current = SECTIONS.find((entry) => entry.id === tab) ?? SECTIONS[0]

  const screen = useMemo(() => {
    if (!state) return null
    if (tab === 'salati') {
      return (
        <Salati
          settings={state.settings}
          onSettings={(patch) => void patchSettings(patch)}
          onOpenMushaf={() => setTab('mushaf')}
          onOpenAdhkari={(category) => {
            setAdhkarCategory(category ?? null)
            setTab('adhkar')
          }}
          onOpenWird={() => setTab('wird')}
          initialSubTab={salatiSubTab}
        />
      )
    }
    if (tab === 'mushaf') {
      return (
        <Mushaf
          settings={state.settings}
          cityTimeZone={cityTimeZoneFor(state.settings)}
          onSettings={(patch) => void patchSettings(patch)}
          startPage={startPage}
          onPlay={playDesktopTrack}
          onPlayRecitation={playDesktopQueue}
        />
      )
    }
    if (tab === 'radio') {
      return <Radio activeTrackId={queue[playing]?.id ?? null} onPlayQueue={playDesktopQueue} />
    }
    if (tab === 'ibtihalat') {
      return (
        <Ibtihalat
          activeTrackId={queue[playing]?.id ?? null}
          favIds={favIds}
          onToggleFavorite={(item) => void toggleFavorite(item)}
          onPlayQueue={playDesktopQueue}
        />
      )
    }
    if (tab === 'lessons') {
      return (
        <Lessons
          channels={state.channels}
          favIds={favIds}
          onChannelsChange={setChannels}
          onToggleFavorite={(item) => void toggleFavorite(item)}
          onPlay={play}
        />
      )
    }
    if (tab === 'recitations') {
      return (
        <Recitations
          favouriteReciters={state.settings.favouriteReciters}
          onToggleFavouriteReciter={toggleFavouriteReciter}
          onPlay={play}
        />
      )
    }
    if (tab === 'wird') {
      return (
        <Home
          wird={wird}
          recent={recent}
          cityTimeZone={cityTimeZoneFor(state.settings)}
          audioOnly={state.settings.audioOnly}
          onShare={() => void share()}
          onPlay={playDesktopTrack}
        />
      )
    }
    if (tab === 'playlists') {
      return (
        <Playlists
          favorites={favorites}
          recent={recent}
          onFavoritesChange={setFavorites}
          onPlay={play}
        />
      )
    }
    if (tab === 'khatma') {
      return (
        <KhatmaScreen
          onOpenPage={(page) => {
            setStartPage(page)
            setTab('mushaf')
          }}
        />
      )
    }
    if (tab === 'adhkar')
      return (
        <Adhkari
          categories={adhkar}
          initialCategory={adhkarCategory ?? undefined}
          cityTimeZone={cityTimeZoneFor(state.settings)}
        />
      )
    if (tab === 'duas')
      return (
        <Duas
          categories={duas}
          initialCategory={focusDuaCat}
          cityTimeZone={cityTimeZoneFor(state.settings)}
        />
      )
    if (tab === 'library')
      return (
        <Library
          key={libraryBook ?? 'library'}
          initialBook={(libraryBook ?? undefined) as LibraryBookId | undefined}
          cityTimeZone={cityTimeZoneFor(state.settings)}
        />
      )
    if (tab === 'downloads') return <Downloads onPlay={play} />
    if (tab === 'settings') {
      return (
        <SettingsScreen
          settings={state.settings}
          version={state.version}
          onSettings={patchSettings}
          onRestored={() => void loadBoot()}
        />
      )
    }
    return (
      <Landing
        wird={wird}
        recent={recent}
        settings={state.settings}
        favIds={favIds}
        onToggleFavorite={(item) => void toggleFavorite(item)}
        onSettings={(patch) => void patchSettings(patch)}
        onOpenWird={() => setTab('wird')}
        onOpenAdhkari={(category) => {
          setAdhkarCategory(category ?? null)
          setTab('adhkar')
        }}
        onOpenSalati={(sub) => {
          if (sub) setSalatiSubTab(sub)
          setTab('salati')
        }}
        onOpenMushafPage={(page) => {
          setStartPage(page)
          setTab('mushaf')
        }}
        onOpenDuas={() => setTab('duas')}
        onPlay={playDesktopTrack}
        onPlayQueue={playDesktopQueue}
      />
    )
  }, [
    state,
    tab,
    salatiSubTab,
    startPage,
    queue,
    playing,
    focusDuaCat,
    favIds,
    favorites,
    recent,
    wird,
    duas,
    adhkar,
    loadBoot,
    patchSettings,
    setChannels,
    toggleFavorite,
    toggleFavouriteReciter,
    share,
    play,
    playDesktopTrack,
    playDesktopQueue
  ])

  if (bootError) {
    return (
      <div className="boot">
        <div className="card" style={{ maxWidth: 340, textAlign: 'center' }}>
          <Logo size={54} />
          <h1 className="card-title" style={{ marginTop: 12 }}>
            مش قادرين نفتح سبيل دلوقتي
          </h1>
          <p className="muted small">{bootError}</p>
          <button type="button" className="primary small" style={{ marginTop: 12 }} onClick={() => void loadBoot()}>
            جرّب تاني
          </button>
        </div>
      </div>
    )
  }

  if (!state) {
    return (
      <div className="boot">
        <Logo size={64} />
      </div>
    )
  }

  const onTouchStart = (event: React.TouchEvent): void => {
    const point = event.touches[0]
    touch.current = { x: point.clientX, y: point.clientY }
  }

  const onTouchEnd = (event: React.TouchEvent): void => {
    const start = touch.current
    touch.current = null
    if (!start) return
    const point = event.changedTouches[0]
    const dx = point.clientX - start.x
    const dy = Math.abs(point.clientY - start.y)
    if (dy > 60) return
    if (!drawer && dx < -36) setDrawer(true)
    if (drawer && dx > 36) setDrawer(false)
  }

  return (
    <div className="m-app">
      <header className="m-head">
        <button
          type="button"
          className={`m-menu${updateInfo.status === 'available' ? ' has-update' : ''}`}
          onClick={() => setDrawer((open) => !open)}
          aria-label={updateInfo.status === 'available' ? 'الأقسام — فيه تحديث جديد' : 'الأقسام'}
          aria-expanded={drawer}
        >
          <span />
          <span />
          <span />
        </button>
        <div className="m-head-text">
          <span className="m-name">{current.label}</span>
          <span className="m-sub">سبيل · ورد ودروس</span>
        </div>
        <button
          type="button"
          className="m-search-btn"
          onClick={() => setSearchOpen(true)}
          aria-label="بحث في التطبيق"
        >
          بحث
        </button>
      </header>

      <main className={`m-main${queue.length > 0 && playerMinimized ? ' has-mini' : ''}`}>
        {adhanRinging && tab !== 'salati' ? (
          <div className="adhan-live-banner" role="alert">
            <div className="adhan-live-text">
              <strong>الأذان يعمل الآن</strong>
              <span className="muted small">اضغط لإيقاف الصوت أو استخدم زر الصوت الجانبي.</span>
            </div>
            <button
              type="button"
              className="primary small"
              onClick={() => {
                window.SabilNative?.stopAdhan?.()
                setAdhanRinging(false)
              }}
            >
              ⏹ إيقاف الأذان
            </button>
          </div>
        ) : null}
        <ErrorBoundary key={tab}>{screen}</ErrorBoundary>
      </main>

      {!drawer ? <div className="m-edge" onTouchStart={onTouchStart} onTouchEnd={onTouchEnd} /> : null}

      <div
        className={`m-scrim${drawer ? ' open' : ''}`}
        onClick={() => setDrawer(false)}
        aria-hidden={!drawer}
      />

      <nav
        className={`m-drawer${drawer ? ' open' : ''}`}
        onTouchStart={onTouchStart}
        onTouchEnd={onTouchEnd}
        aria-hidden={!drawer}
      >
        <div className="m-drawer-brand">
          <Logo size={42} />
          <div>
            <div className="m-drawer-name">سبيل</div>
            <div className="m-drawer-sub">ورد ودروس</div>
          </div>
        </div>

        <ul className="m-nav">
          {SECTIONS.map((section) => (
            <li key={section.id}>
              <button
                type="button"
                className={`m-nav-item${tab === section.id ? ' active' : ''}`}
                onClick={() => {
                  setDrawer(false)
                  setTab(section.id)
                  refreshRecent()
                }}
                aria-current={tab === section.id ? 'page' : undefined}
              >
                <span>{section.label}</span>
              </button>
            </li>
          ))}
        </ul>

        <div className="m-drawer-foot">
          {updateInfo.status === 'available' ? (
            <button type="button" className="m-drawer-update available" onClick={installUpdateFromDrawer}>
              <span>تحديث متاح</span>
              {updateInfo.version ? <Ltr>{updateInfo.version}</Ltr> : null}
              <span>· نزّل الآن</span>
            </button>
          ) : (
            <button
              type="button"
              className="m-drawer-update"
              disabled={updateInfo.status === 'checking'}
              onClick={checkUpdatesFromDrawer}
            >
              {updateInfo.status === 'checking'
                ? 'بيتحقق من التحديث…'
                : updateInfo.status === 'latest'
                  ? 'على آخر نسخة ✓'
                  : updateInfo.status === 'error'
                    ? 'إعادة التحقق من التحديث'
                    : 'تحقق من التحديث'}
            </button>
          )}
          <div className="m-drawer-ver">
            نسخة <Ltr>{state.version}</Ltr>
          </div>
        </div>
      </nav>

      {queue.length > 0 ? (
        <Player
          queue={queue}
          index={playing}
          cityTimeZone={cityTimeZoneFor(state.settings)}
          defaultAudioOnly={state.settings.audioOnly}
          volume={state.settings.volume}
          minimized={playerMinimized}
          favIds={favIds}
          onToggleFavorite={(item) => void toggleFavorite(item)}
          onIndex={setPlaying}
          onVolumeChange={(volume) => void patchSettings({ volume })}
          onMinimize={() => setPlayerMinimized(true)}
          onExpand={() => setPlayerMinimized(false)}
          onClose={() => {
            window.SabilNative?.webMediaStop?.()
            window.SabilNative?.playerStop?.()
            setQueue([])
            setPlayerMinimized(false)
            refreshRecent()
          }}
        />
      ) : null}

      {searchOpen ? (
        <Search
          channels={state.channels}
          duas={duas}
          audioOnly={state.settings.audioOnly}
          onClose={() => setSearchOpen(false)}
          onPlay={playDesktopTrack}
          onPlayQueue={playDesktopQueue}
          onOpenChannel={() => setTab('lessons')}
          onOpenAdhkari={() => setTab('adhkar')}
          onOpenPage={(page) => {
            setStartPage(page)
            setTab('mushaf')
          }}
          onOpenDuas={(catId) => {
            setFocusDuaCat(catId ?? null)
            setTab('duas')
          }}
        />
      ) : null}

      {toast ? <div className="m-toast">{toast}</div> : null}
    </div>
  )
}
