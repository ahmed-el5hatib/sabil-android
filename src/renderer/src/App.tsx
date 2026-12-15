import { useCallback, useEffect, useState } from 'react'
import type { AppState, DownloadJob, DuaCategory, Settings, WirdDay } from '../../shared/types'
import DownloadTray from './components/DownloadTray'
import Duas from './components/Duas'
import Home from './components/Home'
import Lessons from './components/Lessons'
import Logo from './components/Logo'
import SettingsPanel from './components/Settings'
import ShareCard from './components/ShareCard'

type Tab = 'home' | 'lessons' | 'duas' | 'settings'

const TABS: Array<{ id: Tab; label: string }> = [
  { id: 'home', label: 'الرئيسية' },
  { id: 'lessons', label: 'دروس' },
  { id: 'duas', label: 'دعاء' },
  { id: 'settings', label: 'الإعدادات' }
]

export default function App(): React.JSX.Element {
  const [state, setState] = useState<AppState | null>(null)
  const [wird, setWird] = useState<WirdDay | null>(null)
  const [duas, setDuas] = useState<DuaCategory[]>([])
  const [jobs, setJobs] = useState<DownloadJob[]>([])
  const [tab, setTab] = useState<Tab>((window.sabil.initialTab as Tab | null) ?? 'home')
  const [sharing, setSharing] = useState(false)

  useEffect(() => {
    void (async () => {
      const [next, day, categories, list] = await Promise.all([
        window.sabil.state(),
        window.sabil.wird(),
        window.sabil.duas(),
        window.sabil.jobs()
      ])
      setState(next)
      setWird(day)
      setDuas(categories)
      setJobs(list)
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
        {tab === 'home' && <Home wird={wird} onShare={() => setSharing(true)} />}
        {tab === 'lessons' && (
          <Lessons
            channels={state.channels}
            settings={state.settings}
            tools={state.tools}
            onChannels={setChannels}
            onSettings={patchSettings}
            onOpenSettings={() => setTab('settings')}
          />
        )}
        {tab === 'duas' && <Duas categories={duas} />}
        {tab === 'settings' && (
          <SettingsPanel
            state={state}
            onSettings={patchSettings}
            onTools={(tools) => setState((prev) => (prev ? { ...prev, tools } : prev))}
          />
        )}
      </main>

      <DownloadTray jobs={jobs} />

      {sharing && <ShareCard onClose={() => setSharing(false)} />}
    </div>
  )
}
