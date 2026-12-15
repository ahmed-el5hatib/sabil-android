import { Component, useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import type { AppState, DuaCategory, WirdDay } from '../../src/shared/types'
import Duas from '../../src/renderer/src/components/Duas'
import Home from '../../src/renderer/src/components/Home'
import Landing from '../../src/renderer/src/components/Landing'
import Logo from '../../src/renderer/src/components/Logo'
import About from './screens/About'

type Tab = 'home' | 'wird' | 'duas' | 'about'

/** Four taps at the bottom: what he opens the app for, and nothing else yet. */
const TABS: Array<{ id: Tab; label: string }> = [
  { id: 'home', label: 'الرئيسية' },
  { id: 'wird', label: 'وردي' },
  { id: 'duas', label: 'دعاء' },
  { id: 'about', label: 'عن التطبيق' }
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
    return (TABS.some((entry) => entry.id === asked) ? asked : 'home') as Tab
  })
  const [toast, setToast] = useState<string | null>(null)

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

  const screen = useMemo(() => {
    if (tab === 'about') return <About version={state?.version ?? ''} />
    if (tab === 'duas') return <Duas categories={duas} />
    if (tab === 'wird') {
      return <Home wird={wird} recent={[]} onShare={() => void share()} onPlay={() => undefined} />
    }
    return <Landing wird={wird} onOpenWird={() => setTab('wird')} />
  }, [tab, duas, wird, share, state?.version])

  if (!state) {
    return (
      <div className="boot">
        <Logo size={64} />
      </div>
    )
  }

  return (
    <div className="m-app">
      <header className="m-head">
        <Logo size={32} />
        <div className="m-head-text">
          <span className="m-name">سبيل</span>
          <span className="m-sub">ورد ودروس</span>
        </div>
        <span className="m-ver">نسخة {state.version}</span>
      </header>

      <main className="m-main">
        <Boundary key={tab}>{screen}</Boundary>
      </main>

      <nav className="m-tabs">
        {TABS.map((item) => (
          <button
            key={item.id}
            type="button"
            className={`m-tab${tab === item.id ? ' active' : ''}`}
            onClick={() => setTab(item.id)}
            aria-current={tab === item.id ? 'page' : undefined}
          >
            {item.label}
          </button>
        ))}
      </nav>

      {toast ? <div className="m-toast">{toast}</div> : null}
    </div>
  )
}
