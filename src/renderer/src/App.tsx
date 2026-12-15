import { useCallback, useEffect, useState } from 'react'
import type { AppState, DownloadJob, DuaCategory, PlaybackPosition, Settings, WirdDay } from '../../shared/types'
import DownloadTray from './components/DownloadTray'
import Duas from './components/Duas'
import Home from './components/Home'
import Landing from './components/Landing'
import UpdateLine from './components/UpdateLine'
import Player, { type Track } from './components/Player'
import ShareCard from './components/ShareCard'
import Lessons from './components/Lessons'
import Mushaf from './components/Mushaf'
import Playlists from './components/Playlists'
import KhatmaScreen from './components/Khatma'
import Search from './components/Search'
import Logo from './components/Logo'
import SettingsPanel from './components/Settings'

type Tab = 'home' | 'mushaf' | 'lessons' | 'wird' | 'playlists' | 'khatma' | 'duas' | 'settings'

const TABS: Array<{ id: Tab; label: string }> = [
  { id: 'home', label: 'الرئيسية' },
  { id: 'mushaf', label: 'المصحف' },
  { id: 'lessons', label: 'دروس' },
  { id: 'wird', label: 'وردي' },
  { id: 'playlists', label: 'قوائمي' },
  { id: 'khatma', label: 'ختمة' },
  { id: 'duas', label: 'دعاء' },
  { id: 'settings', label: 'الإعدادات' }
]

export default function App(): React.JSX.Element {
  const [state, setState] = useState<AppState | null>(null)
  const [wird, setWird] = useState<WirdDay | null>(null)
  const [duas, setDuas] = useState<DuaCategory[]>([])
  const [jobs, setJobs] = useState<DownloadJob[]>([])
  const [tab, setTab] = useState<Tab>((window.sabil.initialTab as Tab | null) ?? 'home')
  const [track, setTrack] = useState<Track | null>(null)
  const [queue, setQueue] = useState<Track[]>([])
  const [recent, setRecent] = useState<PlaybackPosition[]>([])
  const [sharing, setSharing] = useState(false)
  const [searchOpen, setSearchOpen] = useState(false)
  const [focusChannel, setFocusChannel] = useState<string | null>(null)
  const [startPage, setStartPage] = useState<number | null>(null)

  // One shortcut, everywhere: Ctrl+K or Cmd+K.
  useEffect(() => {
    const onKey = (event: KeyboardEvent): void => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        setSearchOpen((open) => !open)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  useEffect(() => {
    void (async () => {
      const [next, day, categories, list, places] = await Promise.all([
        window.sabil.state(),
        window.sabil.wird(),
        window.sabil.duas(),
        window.sabil.jobs(),
        window.sabil.positions()
      ])
      setState(next)
      setWird(day)
      setDuas(categories)
      setJobs(list)
      setRecent(places)
    })()
    const offJobs = window.sabil.onJobs(setJobs)
    const offTools = window.sabil.onTools((tools) => setState((prev) => (prev ? { ...prev, tools } : prev)))
    return () => {
      offJobs()
      offTools()
    }
  }, [])

  const patchSettings = useCallback(async (patch: Partial<Settings>) => {
    const next = await window.sabil.updateSettings(patch)
    setState((prev) => (prev ? { ...prev, settings: next } : prev))
  }, [])

  const setChannels = useCallback((channels: AppState['channels']) => {
    setState((prev) => (prev ? { ...prev, channels } : prev))
  }, [])

  const play = useCallback((next: Track) => {
    setTrack(next)
    setQueue((prev) => [next, ...prev.filter((item) => item.videoId !== next.videoId)].slice(0, 20))
    window.setTimeout(() => {
      void window.sabil.positions().then(setRecent)
    }, 3000)
  }, [])

  const nextTrack = useCallback(() => {
    setQueue((prev) => {
      if (prev.length < 2) {
        setTrack(null)
        return prev
      }
      setTrack(prev[1])
      return prev.slice(1)
    })
  }, [])

  useEffect(() => {
    const auto = window.sabil.autoPlay
    if (!auto) return
    play({
      videoId: auto,
      title: 'درس تجريبي للتأكد من المشغل',
      channel: 'مصطفى حسني',
      durationSeconds: 757,
      kind: 'audio',
      localPath: window.sabil.localTest ?? null
    })
  }, [play])

  if (!state) {
    return (
      <div className="boot">
        <Logo size={64} />
      </div>
    )
  }

  return (
    <div className="app">
      <aside className="sidebar">
        <div className="brand">
          <Logo size={44} />
          <div>
            <div className="brand-name">سبيل</div>
            <div className="brand-sub">ورد ودروس</div>
          </div>
        </div>

        <nav className="nav">
          {TABS.map((item) => (
            <button
              key={item.id}
              type="button"
              className={`nav-item${tab === item.id ? ' active' : ''}`}
              onClick={() => setTab(item.id)}
            >
              {item.label}
            </button>
          ))}
        </nav>

        <div className="sidebar-foot">
          <span>نسخة {state.version}</span>
        </div>
      </aside>

      <main className="main">
        {tab === 'home' && state ? (
          <>
            <Landing wird={wird} onOpenWird={() => setTab('wird')} />
            <UpdateLine />
          </>
        ) : null}
        {tab === 'wird' && (
          <>
            <Home wird={wird} recent={recent} onShare={() => setSharing(true)} onPlay={play} />
            <UpdateLine />
          </>
        )}
        {tab === 'mushaf' && (
          <Mushaf settings={state?.settings ?? null} onSettings={patchSettings} startPage={startPage} />
        )}
        {tab === 'lessons' && (
          <Lessons
            channels={state.channels}
            settings={state.settings}
            tools={state.tools}
            onChannels={setChannels}
            onSettings={patchSettings}
            onOpenSettings={() => setTab('settings')}
            focusChannel={focusChannel}
            onPlay={play}
          />
        )}
        {tab === 'playlists' && (
          <Playlists
            channels={(state?.channels ?? []).map((entry) => entry.name)}
            onPlay={play}
            onPlayAll={(tracks) => {
              if (tracks.length === 0) return
              setQueue(tracks.slice(1))
              play(tracks[0])
            }}
          />
        )}
        {tab === 'khatma' && <KhatmaScreen />}
        {tab === 'duas' && <Duas categories={duas} />}
        {tab === 'settings' && (
          <SettingsPanel
            state={state}
            onSettings={patchSettings}
            onTools={(tools) => setState((prev) => (prev ? { ...prev, tools } : prev))}
          />
        )}
      </main>

      {track ? <Player track={track} queue={queue} onNext={nextTrack} onClose={() => setTrack(null)} /> : null}
      {searchOpen ? (
        <Search
          channels={state?.channels ?? []}
          duas={duas}
          onClose={() => setSearchOpen(false)}
          onPlay={play}
          onOpenChannel={(id) => {
            setFocusChannel(id)
            setTab('lessons')
          }}
          onOpenPage={(page) => {
            setStartPage(page)
            setTab('mushaf')
          }}
          onOpenDuas={() => setTab('duas')}
        />
      ) : null}

      {sharing ? <ShareCard onClose={() => setSharing(false)} /> : null}
      <DownloadTray jobs={jobs} />
    </div>
  )
}
