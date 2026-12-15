import { Component, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import type { AppState, DuaCategory, WirdDay } from '../../src/shared/types'
import Duas from '../../src/renderer/src/components/Duas'
import Home from '../../src/renderer/src/components/Home'
import Landing from '../../src/renderer/src/components/Landing'
import Logo from '../../src/renderer/src/components/Logo'
import seriesData from '../../src/shared/content/series.json'
import About from './screens/About'
import Downloads from './screens/Downloads'
import Playlists from './screens/Playlists'
import Recitations from './screens/Recitations'
import Player from './player/Player'
import { RECITERS, suraQueue } from './player/queue'
import type { Track } from './player/types'

type Tab =
  | 'home'
  | 'mushaf'
  | 'lessons'
  | 'recitations'
  | 'wird'
  | 'playlists'
  | 'khatma'
  | 'duas'
  | 'downloads'
  | 'settings'
  | 'about'

interface Section {
  id: Tab
  label: string
  /** False until the screen is built on the phone; the drawer says so instead of pretending. */
  ready: boolean
}

/** The desktop rail, in the desktop's order, on a phone. */
const SECTIONS: Section[] = [
  { id: 'home', label: 'الرئيسية', ready: true },
  { id: 'mushaf', label: 'المصحف', ready: false },
  { id: 'lessons', label: 'دروس', ready: false },
  { id: 'recitations', label: 'تلاوات', ready: true },
  { id: 'wird', label: 'وردي', ready: true },
  { id: 'playlists', label: 'قوائمي', ready: true },
  { id: 'khatma', label: 'ختمة', ready: false },
  { id: 'duas', label: 'دعاء', ready: true },
  { id: 'downloads', label: 'المنزّل', ready: true },
  { id: 'settings', label: 'الإعدادات', ready: false },
  { id: 'about', label: 'عن التطبيق', ready: true }
]

/** A blank screen is worse than a sentence, so a broken screen says so. */
class Boundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }

  static getDerivedStateFromError(): { failed: boolean } {
    return { failed: true }
  }

  render(): ReactNode {
    if (this.state.failed) {
      return (
        <section className="page">
          <article className="card">
            <h2 className="card-title">حصلت مشكلة في الشاشة دي</h2>
            <p className="card-body">اقفل التطبيق وافتحه تاني. باقي الشاشات زي ما هي.</p>
          </article>
        </section>
      )
    }
    return this.props.children
  }
}

export default function App(): React.JSX.Element {
  const [state, setState] = useState<AppState | null>(null)
  const [wird, setWird] = useState<WirdDay | null>(null)
  const [duas, setDuas] = useState<DuaCategory[]>([])
  const [tab, setTab] = useState<Tab>(() => {
    // ?tab=wird opens straight on a screen, the way SABIL_TAB does on the desktop,
    // so a capture run can photograph each one.
    const asked = new URLSearchParams(window.location.search).get('tab')
    return (SECTIONS.some((entry) => entry.id === asked) ? asked : 'home') as Tab
  })
  const [queue, setQueue] = useState<Track[]>([])
  const [playing, setPlaying] = useState(0)
  const [drawer, setDrawer] = useState(
    () => new URLSearchParams(window.location.search).get('drawer') === '1'
  )
  const [toast, setToast] = useState<string | null>(null)
  const touch = useRef<{ x: number; y: number } | null>(null)

  useEffect(() => {
    void (async () => {
      const [next, day, categories] = await Promise.all([
        window.sabil.state(),
        window.sabil.wird(),
        window.sabil.duas()
      ])
      setState(next)
      setWird(day)
      setDuas(categories)
    })()
  }, [])

  // Android's back button closes the drawer before it closes the app.
  useEffect(() => {
    window.SabilNative?.setDrawerOpen?.(drawer)
  }, [drawer])

  useEffect(() => {
    window.__sabilCloseDrawer = () => setDrawer(false)
    return () => {
      window.__sabilCloseDrawer = null
    }
  }, [])

  const say = useCallback((message: string) => {
    setToast(message)
    window.setTimeout(() => setToast(null), 2200)
  }, [])

  /** Sharing the verse leaves the app with the phone's own share sheet. */
  const share = useCallback(async () => {
    if (!wird) return
    const text = `${wird.verse.text}\n\n${wird.verse.ref}\n— سبيل`
    try {
      if (navigator.share) {
        await navigator.share({ text })
        return
      }
    } catch {
      /* he cancelled the sheet, or the phone has no share target */
    }
    try {
      await navigator.clipboard.writeText(text)
      say('اتنسخ')
    } catch {
      say('مش عارف ينسخ على الجهاز ده')
    }
  }, [wird, say])

  const go = useCallback(
    (section: Section) => {
      setDrawer(false)
      if (!section.ready) {
        say('الشاشة دي لسه جاية.')
        return
      }
      setTab(section.id)
    },
    [say]
  )

  const play = useCallback((tracks: Track[], at: number) => {
    if (tracks.length === 0) return
    setQueue(tracks)
    setPlaying(Math.max(0, Math.min(at, tracks.length - 1)))
  }, [])

  // A series row asks for its YouTube playlist; on the phone that opens our
  // player with the playlist inside it, instead of leaving for YouTube.
  useEffect(() => {
    const onPlaylist = (event: Event): void => {
      const detail = (event as CustomEvent<{ playlistId: string }>).detail
      const entry = (seriesData.series as Array<{ playlistId: string; title: string; author: string }>).find(
        (series) => series.playlistId === detail.playlistId
      )
      play(
        [
          {
            kind: 'video',
            title: entry?.title ?? 'سلسلة',
            subtitle: entry?.author ?? 'يوتيوب',
            playlistId: detail.playlistId
          }
        ],
        0
      )
    }
    window.addEventListener('sabil:playlist', onPlaylist)
    return () => window.removeEventListener('sabil:playlist', onPlaylist)
  }, [play])

  // One lesson is one video: it opens in our player with the lesson's own name,
  // because a link handed to another app is a lesson that never starts.
  useEffect(() => {
    const onVideo = (event: Event): void => {
      const detail = (event as CustomEvent<{ videoId: string | null; playlistId: string | null; title: string }>)
        .detail
      const series = detail.playlistId
        ? (seriesData.series as Array<{ playlistId: string; title: string; author: string }>).find(
            (entry) => entry.playlistId === detail.playlistId
          )
        : undefined
      play(
        [
          {
            kind: 'video',
            title: detail.title || series?.title || 'درس',
            subtitle: series?.author ?? 'يوتيوب',
            videoId: detail.videoId ?? undefined,
            playlistId: detail.playlistId ?? undefined
          }
        ],
        0
      )
    }
    window.addEventListener('sabil:video', onVideo)
    return () => window.removeEventListener('sabil:video', onVideo)
  }, [play])

  // ?play=<n> opens the player on a reciter's first sura, and ?play=video:<id>
  // opens a series. A device check uses this to photograph the player the way it
  // really looks instead of guessing where to tap.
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
          { kind: 'video', title: entry?.title ?? 'سلسلة', subtitle: entry?.author ?? 'يوتيوب', playlistId }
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
    if (tab === 'about') return <About version={state?.version ?? ''} />
    if (tab === 'recitations') return <Recitations onPlay={play} />
    if (tab === 'playlists') return <Playlists onPlay={play} />
    if (tab === 'downloads') return <Downloads onPlay={play} />
    if (tab === 'duas') return <Duas categories={duas} />
    if (tab === 'wird') {
      return <Home wird={wird} recent={[]} onShare={() => void share()} onPlay={() => undefined} />
    }
    return <Landing wird={wird} onOpenWird={() => setTab('wird')} />
  }, [tab, duas, wird, share, state?.version, play])

  if (!state) {
    return (
      <div className="boot">
        <Logo size={64} />
      </div>
    )
  }

  /** A swipe from the right edge opens it; a swipe back to the right closes it. */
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
          className="m-menu"
          onClick={() => setDrawer((open) => !open)}
          aria-label="الأقسام"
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
        <span className="m-ver">نسخة {state.version}</span>
      </header>

      <main className="m-main">
        <Boundary key={tab}>{screen}</Boundary>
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
          <Logo size={44} />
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
                className={`m-nav-item${tab === section.id ? ' active' : ''}${section.ready ? '' : ' soon'}`}
                onClick={() => go(section)}
                aria-current={tab === section.id ? 'page' : undefined}
              >
                <span>{section.label}</span>
                {section.ready ? null : <span className="m-soon">قريب</span>}
              </button>
            </li>
          ))}
        </ul>

        <div className="m-drawer-foot">نسخة {state.version}</div>
      </nav>

      {queue.length > 0 ? (
        <Player
          queue={queue}
          index={playing}
          onIndex={setPlaying}
          onClose={() => {
            window.SabilNative?.playerStop?.()
            setQueue([])
          }}
        />
      ) : null}

      {toast ? <div className="m-toast">{toast}</div> : null}
    </div>
  )
}
