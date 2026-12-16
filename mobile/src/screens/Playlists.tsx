import { useEffect, useMemo, useState } from 'react'
import {
  deleteLessonNote,
  formatNotesForCopy,
  loadLessonNotes,
  searchLessonNotes,
  type LessonNote
} from '@core/src/shared/lesson-notes'
import { clockTime, count, pageNumber } from '@core/src/shared/numerals'
import type { Playlist, PlaylistItem } from '@core/src/shared/playlists'
import type { PlaybackPosition } from '@core/src/shared/types'
import { Num } from '@core/src/renderer/src/components/Num'
import Thumb from '@core/src/renderer/src/components/Thumb'
import type { Track } from '../player/types'
import { copyToClipboard } from '../storage'

interface Props {
  favorites: PlaylistItem[]
  recent: PlaybackPosition[]
  onFavoritesChange: (items: PlaylistItem[]) => void
  onPlay: (tracks: Track[], at: number) => void
}

function itemToTrack(item: PlaylistItem): Track {
  if (item.audioUrl) {
    return {
      kind: 'audio',
      id: item.videoId,
      title: item.title,
      subtitle: item.channel,
      url: item.audioUrl,
      durationSeconds: item.durationSeconds
    }
  }
  const isPl = item.videoId.startsWith('pl:')
  return {
    kind: 'video',
    id: item.videoId,
    videoId: isPl ? undefined : item.videoId,
    playlistId: item.playlistId ?? (isPl ? item.videoId.slice(3) : undefined),
    title: item.title,
    subtitle: item.channel,
    durationSeconds: item.durationSeconds
  }
}

function positionToTrack(pos: PlaybackPosition): Track {
  if (pos.audioUrl) {
    return {
      kind: 'audio',
      id: pos.videoId,
      title: pos.title,
      subtitle: pos.channel ?? 'تلاوة',
      url: pos.audioUrl,
      durationSeconds: pos.durationSeconds,
      startSeconds: pos.seconds
    }
  }
  const isPl = pos.videoId.startsWith('pl:')
  return {
    kind: 'video',
    id: pos.videoId,
    videoId: isPl ? undefined : pos.videoId,
    playlistId: pos.playlistId ?? (isPl ? pos.videoId.slice(3) : undefined),
    title: pos.title,
    subtitle: pos.channel ?? 'درس',
    durationSeconds: pos.durationSeconds,
    startSeconds: pos.seconds
  }
}

/**
 * قوائمي + المفضلة + كمّل اللي بدأته — على نفس طبقة البيانات مع سطح المكتب،
 * وتشغّل الدروس والتلاوات من نفس المشغل الموحّد.
 */
export default function Playlists({
  favorites,
  recent,
  onFavoritesChange,
  onPlay
}: Props): React.JSX.Element {
  const [lists, setLists] = useState<Playlist[]>([])
  const [name, setName] = useState('')
  const [code, setCode] = useState<string | null>(null)
  const [paste, setPaste] = useState('')
  const [note, setNote] = useState<string | null>(null)
  const [lessonNotes, setLessonNotes] = useState<LessonNote[]>(() => loadLessonNotes())
  const [notesQuery, setNotesQuery] = useState('')
  const filteredNotes = useMemo(() => searchLessonNotes(lessonNotes, notesQuery), [lessonNotes, notesQuery])

  const refresh = async (): Promise<void> => {
    const next = (await window.sabil.playlists()) as Playlist[]
    setLists(next ?? [])
  }

  useEffect(() => {
    void refresh()
  }, [])

  const create = async (): Promise<void> => {
    if (!name.trim()) return
    const res = (await window.sabil.playlistCreate(name.trim())) as { playlists: Playlist[] }
    setLists(res.playlists ?? [])
    setName('')
    setNote('اتعملت القائمة.')
  }

  const removeList = async (id: string): Promise<void> => {
    const res = (await window.sabil.playlistDelete(id)) as { playlists: Playlist[] }
    setLists(res.playlists ?? [])
    setCode(null)
  }

  const moveItem = async (listId: string, videoId: string, dir: -1 | 1): Promise<void> => {
    const res = (await window.sabil.playlistMove(listId, videoId, dir)) as { playlists: Playlist[] }
    setLists(res.playlists ?? [])
  }

  const removeItem = async (listId: string, videoId: string): Promise<void> => {
    const res = (await window.sabil.playlistRemove(listId, videoId)) as { playlists: Playlist[] }
    setLists(res.playlists ?? [])
  }

  const shareList = async (id: string): Promise<void> => {
    const value = (await window.sabil.playlistCode(id)) as string | null
    setCode(value)
    if (value) {
      const ok = await copyToClipboard(value)
      setNote(ok ? `اتنسخ كود القائمة (${pageNumber(value.length)} حرف).` : 'الكود جاهز تحت للنسخ.')
    }
  }

  const importList = async (): Promise<void> => {
    if (!paste.trim()) return
    const res = (await window.sabil.playlistImport(paste.trim())) as {
      imported: number
      error: string | null
      playlists: Playlist[]
    }
    setLists(res.playlists ?? [])
    setPaste('')
    setNote(res.error ?? `اتستوردت القائمة (${count(res.imported)} عنصر).`)
  }

  return (
    <section className="page">
      <header className="page-head">
        <div>
          <h1 className="display">قوائمي</h1>
          <p className="muted">قوائمك والمفضلة وكمّل اللي بدأته — كلها محفوظة على جهازك.</p>
        </div>
      </header>

      {note ? <p className="notice">{note}</p> : null}

      <article className="card">
        <h2 className="card-title">كمّل اللي بدأته</h2>
        {recent.length === 0 ? (
          <p className="card-note">لسه ما سمعتش حاجة. أول ما تشغّل درس أو تلاوة هتلاقيها هنا من مكان ما وقفت.</p>
        ) : (
          <ul className="playlist-tracks">
            {recent.slice(0, 8).map((pos) => (
              <li key={pos.videoId} className="playlist-track">
                <button
                  type="button"
                  className="playlist-track-name"
                  onClick={() => onPlay([positionToTrack(pos)], 0)}
                >
                  <span>{pos.title}</span>
                  <span className="playlist-track-sub">
                    {pos.channel ? `${pos.channel} · ` : ''}
                    عند <Num>{clockTime(pos.seconds)}</Num>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </article>

      <article className="card">
        <div className="m-card-head-row">
          <h2 className="card-title" style={{ margin: 0 }}>
            ★ المفضلة (<Num>{count(favorites.length)}</Num>)
          </h2>
          {favorites.length > 0 ? (
            <button
              type="button"
              className="primary small"
              onClick={() => onPlay(favorites.map(itemToTrack), 0)}
            >
              شغّل الكل
            </button>
          ) : null}
        </div>
        {favorites.length === 0 ? (
          <p className="card-note">مفيش حاجة في المفضلة لسه. دوس النجمة ★ جنب أي درس أو في المشغل.</p>
        ) : (
          <ul className="playlist-tracks">
            {favorites.map((item, idx) => (
              <li key={item.videoId} className="playlist-track">
                <Thumb videoId={item.videoId} playlistId={item.playlistId} title={item.title} subtitle={item.channel} size="sm" />
                <button
                  type="button"
                  className="playlist-track-name"
                  onClick={() => onPlay(favorites.map(itemToTrack), idx)}
                >
                  <span>{item.title}</span>
                  <span className="playlist-track-sub">{item.channel}</span>
                </button>
                <button
                  type="button"
                  className="playlist-track-drop"
                  aria-label="شيل من المفضلة"
                  onClick={async () => {
                    const res = (await window.sabil.favoriteToggle(item)) as { favorites: PlaylistItem[] }
                    onFavoritesChange(res.favorites ?? [])
                  }}
                >
                  ✕
                </button>
              </li>
            ))}
          </ul>
        )}
      </article>

      <article className="card">
        <div className="m-card-head-row">
          <h2 className="card-title" style={{ margin: 0 }}>
            ✎ فوائدي (<Num>{count(lessonNotes.length)}</Num>)
          </h2>
          {filteredNotes.length > 0 ? (
            <button
              type="button"
              className="ghost-button small"
              onClick={async () => {
                const ok = await copyToClipboard(formatNotesForCopy(filteredNotes))
                if (ok) setNote('اتنسخت كل الفوائد.')
              }}
            >
              نسخ الكل
            </button>
          ) : null}
        </div>
        {lessonNotes.length > 0 ? (
          <input
            className="playlist-input"
            style={{ width: '100%', marginTop: 8, marginBottom: 8 }}
            value={notesQuery}
            placeholder="دوّر في فوائد الدروس…"
            onChange={(e) => setNotesQuery(e.target.value)}
          />
        ) : null}
        {filteredNotes.length === 0 ? (
          <p className="card-note">
            {lessonNotes.length === 0
              ? 'وأنت بتسمع أي درس اضغط «+ فائدة» في المشغّل عشان تحفظ الفائدة بالتوقيت وترجع لها بضغطة واحدة.'
              : 'مفيش فائدة مطابقة للبحث ده.'}
          </p>
        ) : (
          <ul className="playlist-tracks">
            {filteredNotes.map((entry) => (
              <li key={entry.id} className="playlist-track" style={{ alignItems: 'flex-start' }}>
                <button
                  type="button"
                  className="playlist-track-name"
                  onClick={() =>
                    onPlay(
                      [
                        entry.audioUrl
                          ? {
                              kind: 'audio',
                              id: entry.videoId,
                              title: entry.title,
                              subtitle: entry.channel ?? 'درس',
                              url: entry.audioUrl,
                              startSeconds: entry.seconds
                            }
                          : {
                              kind: 'video',
                              id: entry.videoId,
                              videoId: entry.videoId.startsWith('pl:') ? undefined : entry.videoId,
                              playlistId: entry.playlistId ?? undefined,
                              title: entry.title,
                              subtitle: entry.channel ?? 'درس',
                              startSeconds: entry.seconds
                            }
                      ],
                      0
                    )
                  }
                >
                  <span>{entry.text}</span>
                  <span className="playlist-track-sub">
                    {entry.title} · عند <Num>{clockTime(entry.seconds)}</Num>
                  </span>
                </button>
                <button
                  type="button"
                  className="playlist-track-drop"
                  aria-label="احذف الفائدة"
                  onClick={() => setLessonNotes(deleteLessonNote(entry.id))}
                >
                  ✕
                </button>
              </li>
            ))}
          </ul>
        )}
      </article>

      <article className="card">
        <h2 className="card-title">قوائمك</h2>
        <div className="playlist-new">
          <input
            className="playlist-input"
            value={name}
            placeholder="اسم قائمة جديدة بأي اسم عربي"
            onChange={(event) => setName(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') void create()
            }}
          />
          <button type="button" className="primary small" onClick={() => void create()} disabled={!name.trim()}>
            أنشئ
          </button>
        </div>

        {lists.length === 0 ? (
          <p className="card-note">لسه مفيش قوائم. اعمل واحدة وضيف فيها دروس أو تلاوات من أي مكان.</p>
        ) : (
          <ul className="playlist-list">
            {lists.map((entry) => (
              <li key={entry.id} className="playlist-row">
                <div className="m-card-head-row">
                  <button
                    type="button"
                    className="playlist-name"
                    disabled={entry.items.length === 0}
                    onClick={() => onPlay(entry.items.map(itemToTrack), 0)}
                  >
                    <span>{entry.name}</span>
                    <span className="playlist-count">
                      <Num>{count(entry.items.length)}</Num> عنصر
                    </span>
                  </button>
                  <div className="row">
                    {entry.items.length > 0 ? (
                      <button type="button" className="ghost-button small" onClick={() => void shareList(entry.id)}>
                        كود
                      </button>
                    ) : null}
                    <button
                      type="button"
                      className="playlist-drop"
                      aria-label={`امسح ${entry.name}`}
                      onClick={() => void removeList(entry.id)}
                    >
                      ✕
                    </button>
                  </div>
                </div>

                {entry.items.length > 0 ? (
                  <ul className="playlist-tracks">
                    {entry.items.map((item, idx) => (
                      <li key={`${entry.id}-${item.videoId}`} className="playlist-track">
                        <button
                          type="button"
                          className="playlist-track-name"
                          onClick={() => onPlay(entry.items.map(itemToTrack), idx)}
                        >
                          <span>{item.title}</span>
                          {item.channel ? <span className="playlist-track-sub">{item.channel}</span> : null}
                        </button>
                        <div className="row">
                          <button
                            type="button"
                            className="icon-button"
                            disabled={idx === 0}
                            onClick={() => void moveItem(entry.id, item.videoId, -1)}
                            aria-label="فوق"
                          >
                            ↑
                          </button>
                          <button
                            type="button"
                            className="icon-button"
                            disabled={idx === entry.items.length - 1}
                            onClick={() => void moveItem(entry.id, item.videoId, 1)}
                            aria-label="تحت"
                          >
                            ↓
                          </button>
                          <button
                            type="button"
                            className="playlist-track-drop"
                            aria-label="شيل من القائمة"
                            onClick={() => void removeItem(entry.id, item.videoId)}
                          >
                            ✕
                          </button>
                        </div>
                      </li>
                    ))}
                  </ul>
                ) : null}
              </li>
            ))}
          </ul>
        )}

        {code ? (
          <div className="code-box" style={{ marginTop: 12 }}>
            <textarea readOnly value={code} rows={3} onFocus={(e) => e.currentTarget.select()} />
          </div>
        ) : null}
      </article>

      <article className="card">
        <h2 className="card-title">استيراد قائمة بكود</h2>
        <div className="import-box">
          <textarea
            value={paste}
            rows={2}
            placeholder="الصق كود القائمة هنا (بيبدأ بـ «سبيل:»)"
            onChange={(e) => setPaste(e.target.value)}
          />
          <button type="button" className="primary small" disabled={!paste.trim()} onClick={() => void importList()}>
            استورد
          </button>
        </div>
      </article>
    </section>
  )
}
