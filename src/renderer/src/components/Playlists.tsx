import { useEffect, useState } from 'react'
import type { Track } from './Player'
import { count } from '../lib/format'

interface Item {
  videoId: string
  title: string
  channel: string
  durationSeconds: number
}

interface List {
  id: string
  name: string
  createdAt: number
  items: Item[]
}

interface Props {
  onPlay: (track: Track) => void
  onPlayAll: (tracks: Track[]) => void
  /** The channels he has added, by name, so an import can say what is missing. */
  channels: string[]
}

const asTrack = (item: Item): Track => ({
  videoId: item.videoId,
  title: item.title,
  channel: item.channel,
  durationSeconds: item.durationSeconds,
  kind: 'audio'
})

export default function Playlists({ onPlay, onPlayAll, channels }: Props): React.JSX.Element {
  const [lists, setLists] = useState<List[]>([])
  const [selected, setSelected] = useState<string | null>(null)
  const [name, setName] = useState('')
  const [code, setCode] = useState<string | null>(null)
  const [paste, setPaste] = useState('')
  const [note, setNote] = useState<string | null>(null)

  const refresh = async (keep?: string | null): Promise<void> => {
    const next = (await window.sabil.playlists()) as List[]
    setLists(next)
    const wanted = keep ?? selected
    setSelected(wanted && next.some((entry) => entry.id === wanted) ? wanted : (next[0]?.id ?? null))
  }

  useEffect(() => {
    void refresh()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const list = lists.find((entry) => entry.id === selected) ?? null

  const create = async (): Promise<void> => {
    const created = (await window.sabil.playlistCreate(name.trim() || 'قائمة جديدة')) as { playlists: List[] }
    setName('')
    setLists(created.playlists)
    setSelected(created.playlists[0]?.id ?? null)
  }

  const rename = async (): Promise<void> => {
    if (!list || !name.trim()) return
    const next = (await window.sabil.playlistRename(list.id, name.trim())) as { playlists: List[] }
    setName('')
    setLists(next.playlists)
  }

  const remove = async (): Promise<void> => {
    if (!list) return
    const next = (await window.sabil.playlistDelete(list.id)) as { playlists: List[] }
    setLists(next.playlists)
    setSelected(next.playlists[0]?.id ?? null)
  }

  const showCode = async (): Promise<void> => {
    if (!list) return
    const value = (await window.sabil.playlistCode(list.id)) as string | null
    setCode(value)
    setNote(value ? `طول الكود ${count(value.length)} حرف. انسخه وابعته.` : null)
  }

  const importCode = async (): Promise<void> => {
    const result = (await window.sabil.playlistImport(paste.trim())) as {
      imported: number
      skipped: number
      error: string | null
      playlists: List[]
    }
    if (result.error) {
      setNote(result.error)
      return
    }
    setLists(result.playlists)
    setSelected(result.playlists[0]?.id ?? null)
    setPaste('')
    setNote(
      result.skipped > 0
        ? `اتضافت القائمة كنسخة: ${count(result.imported)} درس، و${count(result.skipped)} مش عارفين نقراهُم.`
        : `اتضافت القائمة كنسخة: ${count(result.imported)} درس.`
    )
  }

  return (
    <section className="page playlists">
      <header className="page-head">
        <h1 className="page-title">قوائمي</h1>
        <p className="muted small">قوائمك على جهازك، من غير حساب ولا سيرفر. والمشاركة بكود تنسخه.</p>
      </header>

      <div className="playlist-layout">
        <aside className="playlist-side">
          <div className="playlist-new">
            <input value={name} placeholder="اسم قائمة جديدة" onChange={(event) => setName(event.target.value)} />
            <button type="button" className="primary small" onClick={() => void create()}>
              أنشئ
            </button>
          </div>
          <ul className="playlist-list">
            {lists.map((entry) => (
              <li key={entry.id}>
                <button
                  type="button"
                  className={`playlist-item${entry.id === selected ? ' active' : ''}`}
                  onClick={() => {
                    setSelected(entry.id)
                    setCode(null)
                    setNote(null)
                  }}
                >
                  <span className="playlist-name">{entry.name}</span>
                  <span className="count-pill">{entry.items.length}</span>
                </button>
              </li>
            ))}
            {lists.length === 0 ? <li className="muted small">مفيش قوائم لسه.</li> : null}
          </ul>
        </aside>

        <div className="playlist-main">
          {list ? (
            <>
              <div className="playlist-head">
                <h2 className="card-title">{list.name}</h2>
                <div className="playlist-actions">
                  <button
                    type="button"
                    className="primary small"
                    disabled={list.items.length === 0}
                    onClick={() => onPlayAll(list.items.map(asTrack))}
                  >
                    شغّل القائمة
                  </button>
                  <button type="button" className="ghost-button small" onClick={() => void showCode()}>
                    اعرض الكود
                  </button>
                  {code ? (
                    <button
                      type="button"
                      className="ghost-button small"
                      onClick={() => {
                        void navigator.clipboard.writeText(code)
                        setNote('اتنسخ الكود. ابعته لأي حد عايز يشارك القائمة.')
                      }}
                    >
                      انسخ
                    </button>
                  ) : null}
                  <button type="button" className="ghost-button small" onClick={() => void rename()}>
                    غيّر الاسم
                  </button>
                  <button type="button" className="quiet-danger small" onClick={() => void remove()}>
                    امسح القائمة
                  </button>
                </div>
              </div>

              <ul className="playlist-items">
                {list.items.map((item, index) => (
                  <li key={item.videoId}>
                    <span className="row-tools">
                      <button
                        type="button"
                        className="icon-button"
                        title="اطلع"
                        onClick={() =>
                          void window.sabil
                            .playlistMove(list.id, item.videoId, -1)
                            .then((next) => setLists((next as { playlists: List[] }).playlists))
                        }
                      >
                        ↑
                      </button>
                      <button
                        type="button"
                        className="icon-button"
                        title="انزل"
                        onClick={() =>
                          void window.sabil
                            .playlistMove(list.id, item.videoId, 1)
                            .then((next) => setLists((next as { playlists: List[] }).playlists))
                        }
                      >
                        ↓
                      </button>
                    </span>
                    <span className="muted small row-index">{index + 1}</span>
                    <button type="button" className="lesson-title" onClick={() => onPlay(asTrack(item))}>
                      {item.title}
                    </button>
                    <span className="muted small">
                      {item.channel}
                      {item.channel && !channels.includes(item.channel) ? ' · قناة مش مضافة' : ''}
                    </span>
                    <button
                      type="button"
                      className="row-remove"
                      onClick={() =>
                        void window.sabil
                          .playlistRemove(list.id, item.videoId)
                          .then((next) => setLists((next as { playlists: List[] }).playlists))
                      }
                    >
                      احذف
                    </button>
                  </li>
                ))}
                {list.items.length === 0 ? <li className="muted small">القائمة فاضية. ضيف دروس من تاب «دروس».</li> : null}
              </ul>

              {code ? (
                <div className="code-box">
                  <textarea readOnly value={code} onFocus={(event) => event.currentTarget.select()} rows={3} />
                  <button type="button" className="ghost-button small" onClick={() => void navigator.clipboard.writeText(code)}>
                    انسخ
                  </button>
                </div>
              ) : null}
            </>
          ) : lists.length === 0 ? (
            <div className="empty-card">
              <h2 className="card-title">إيه فايدة القوائم؟</h2>
              <p>
                القوائم بتجمّع دروس من قنوات مختلفة في ترتيب تحبه، وبتشتغل ورا بعضها من غير ما تدوّر
                على كل درس لوحده.
              </p>
              <p>
                اكتب اسم في الخانة اللي فوق واضغط «أنشئ». بعدها افتح تاب «دروس» واختار الدرس من الزر
                الصغير اللي جنب «شغّل».
              </p>
            </div>
          ) : (
            <p className="muted">اختار قائمة من القايمة على اليمين.</p>
          )}

          <div className="import-box">
            <h3 className="card-title">عندك كود من حد؟</h3>
            <textarea value={paste} rows={3} placeholder="الصق الكود هنا (بيبدأ بـ «سبيل:»)" onChange={(event) => setPaste(event.target.value)} />
            <button
              type="button"
              className="primary small"
              aria-disabled={!paste.trim()}
              onClick={() => {
                if (!paste.trim()) {
                  setNote('الصق الكود الأول، وبعدها اضغط استورد.')
                  return
                }
                void importCode()
              }}
            >
              استورد
            </button>
            {note ? <p className="muted small">{note}</p> : null}
          </div>
        </div>
      </div>
    </section>
  )
}
