import { useState } from 'react'
import { toArabicDigits } from '../../../src/renderer/src/lib/format'
import type { Track } from '../player/types'
import {
  createPlaylist,
  deletePlaylist,
  favorites,
  playlists,
  recent,
  removeFromPlaylist,
  savePlaylists
} from '../storage'

interface Props {
  onPlay: (tracks: Track[], at: number) => void
}

const toTracks = (saved: Array<{ kind: 'audio' | 'video'; title: string; subtitle: string; url?: string; playlistId?: string; videoId?: string }>): Track[] =>
  saved.map((entry) => ({
    kind: entry.kind,
    title: entry.title,
    subtitle: entry.subtitle,
    url: entry.url,
    playlistId: entry.playlistId,
    videoId: entry.videoId
  }))

/**
 * قوائمي: his own lists, his favourites, and where he stopped.
 *
 * Everything here is what he built by tapping, kept on the phone, and it is the
 * same shape the player takes, so a list plays exactly like a sura queue does.
 */
export default function Playlists({ onPlay }: Props): React.JSX.Element {
  const [name, setName] = useState('')
  const [tick, setTick] = useState(0)
  const refresh = (): void => setTick((value) => value + 1)

  const lists = playlists()
  const favouriteTracks = favorites()
  const stopped = recent()

  const add = (): void => {
    if (!name.trim()) return
    createPlaylist(name)
    setName('')
    refresh()
  }

  return (
    <section className="page" key={tick}>
      <h2 className="page-title">قوائمي</h2>

      <article className="card">
        <h3 className="card-title">قوائمي</h3>
        <div className="playlist-new">
          <input
            className="playlist-input"
            value={name}
            placeholder="اسم قائمة جديدة"
            onChange={(event) => setName(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') add()
            }}
          />
          <button type="button" className="playlist-add" onClick={add} disabled={!name.trim()}>
            أنشئ
          </button>
        </div>

        {lists.length === 0 ? (
          <p className="card-note">لسه مفيش قوائم. اعمل واحدة، وبعدها ضيف فيها أي حاجة بتسمعها.</p>
        ) : (
          <ul className="playlist-list">
            {lists.map((entry) => (
              <li key={entry.id} className="playlist-row">
                <button
                  type="button"
                  className="playlist-name"
                  onClick={() => {
                    if (entry.tracks.length > 0) onPlay(toTracks(entry.tracks), 0)
                  }}
                  disabled={entry.tracks.length === 0}
                >
                  {entry.name}
                  <span className="playlist-count">{toArabicDigits(entry.tracks.length)} عنصر</span>
                </button>
                <button
                  type="button"
                  className="playlist-drop"
                  aria-label={`امسح ${entry.name}`}
                  onClick={() => {
                    deletePlaylist(entry.id)
                    refresh()
                  }}
                >
                  ✕
                </button>
                {entry.tracks.length > 0 ? (
                  <ul className="playlist-tracks">
                    {entry.tracks.map((track) => (
                      <li key={`${entry.id}-${track.title}`} className="playlist-track">
                        <button
                          type="button"
                          className="playlist-track-name"
                          onClick={() => onPlay(toTracks(entry.tracks), entry.tracks.indexOf(track))}
                        >
                          {track.title}
                        </button>
                        <button
                          type="button"
                          className="playlist-track-drop"
                          aria-label="شيل من القائمة"
                          onClick={() => {
                            removeFromPlaylist(entry.id, track)
                            refresh()
                          }}
                        >
                          −
                        </button>
                      </li>
                    ))}
                  </ul>
                ) : null}
              </li>
            ))}
          </ul>
        )}
        <button
          type="button"
          className="playlist-sort"
          onClick={() => {
            savePlaylists([...lists].sort((a, b) => b.at - a.at))
            refresh()
          }}
        >
          رتّب بالأحدث
        </button>
      </article>

      <article className="card">
        <h3 className="card-title">المفضلة</h3>
        {favouriteTracks.length === 0 ? (
          <p className="card-note">مفيش حاجة في المفضلة. في المشغل، دوس القلب على أي حاجة بتعجبك.</p>
        ) : (
          <ul className="playlist-tracks">
            {favouriteTracks.map((track, at) => (
              <li key={`fav-${track.title}-${at}`} className="playlist-track">
                <button
                  type="button"
                  className="playlist-track-name"
                  onClick={() => onPlay(toTracks(favouriteTracks), at)}
                >
                  {track.title}
                  <span className="playlist-track-sub">{track.subtitle}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </article>

      <article className="card">
        <h3 className="card-title">كمّل اللي بدأته</h3>
        {stopped.length === 0 ? (
          <p className="card-note">لسه ما سمعتش حاجة. أول ما تشغّل حاجة هتلاقيها هنا.</p>
        ) : (
          <ul className="playlist-tracks">
            {stopped.map((entry, at) => (
              <li key={`recent-${entry.track.title}-${at}`} className="playlist-track">
                <button
                  type="button"
                  className="playlist-track-name"
                  onClick={() => onPlay(toTracks([entry.track]), 0)}
                >
                  {entry.track.title}
                  <span className="playlist-track-sub">{entry.track.subtitle}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </article>
    </section>
  )
}
