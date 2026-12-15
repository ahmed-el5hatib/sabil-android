/**
 * His own lists, on his machine.
 *
 * A playlist is local data: a name and an ordered set of items, each carrying
 * enough to be rebuilt elsewhere (video id, title, channel). Nothing here talks
 * to a server, and sharing is a code he can paste, not an account.
 */
import fs from 'node:fs'
import path from 'node:path'
import zlib from 'node:zlib'
import { randomUUID } from 'node:crypto'

export interface PlaylistItem {
  videoId: string
  title: string
  channel: string
  durationSeconds: number
}

export interface Playlist {
  id: string
  name: string
  createdAt: number
  items: PlaylistItem[]
}

export interface PlaylistFile {
  version: 1
  playlists: Playlist[]
}

const CODE_PREFIX = 'سبيل:'

function read(file: string): PlaylistFile {
  try {
    const parsed = JSON.parse(fs.readFileSync(file, 'utf8')) as PlaylistFile
    if (!parsed || !Array.isArray(parsed.playlists)) return { version: 1, playlists: [] }
    return { version: 1, playlists: parsed.playlists.filter((list) => list && typeof list.id === 'string') }
  } catch {
    return { version: 1, playlists: [] }
  }
}

function write(file: string, data: PlaylistFile): PlaylistFile {
  fs.mkdirSync(path.dirname(file), { recursive: true })
  const tmp = `${file}.tmp`
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2), 'utf8')
  fs.renameSync(tmp, file)
  return data
}

const cleanItem = (input: Partial<PlaylistItem>): PlaylistItem | null => {
  const videoId = String(input.videoId ?? '').trim()
  if (!videoId) return null
  return {
    videoId,
    title: String(input.title ?? '').trim() || videoId,
    channel: String(input.channel ?? '').trim(),
    durationSeconds: Math.max(0, Number(input.durationSeconds) || 0)
  }
}

export function listPlaylists(file: string): Playlist[] {
  return read(file).playlists
}

export function createPlaylist(file: string, name: string): PlaylistFile {
  const data = read(file)
  const clean = name.trim() || 'قائمة جديدة'
  data.playlists.unshift({ id: randomUUID(), name: clean, createdAt: Date.now(), items: [] })
  return write(file, data)
}

export function renamePlaylist(file: string, id: string, name: string): PlaylistFile {
  const data = read(file)
  const list = data.playlists.find((entry) => entry.id === id)
  if (list) list.name = name.trim() || list.name
  return write(file, data)
}

export function deletePlaylist(file: string, id: string): PlaylistFile {
  const data = read(file)
  data.playlists = data.playlists.filter((entry) => entry.id !== id)
  return write(file, data)
}

export function addToPlaylist(file: string, id: string, item: Partial<PlaylistItem>): PlaylistFile {
  const data = read(file)
  const list = data.playlists.find((entry) => entry.id === id)
  const clean = cleanItem(item)
  if (list && clean && !list.items.some((entry) => entry.videoId === clean.videoId)) list.items.push(clean)
  return write(file, data)
}

export function removeFromPlaylist(file: string, id: string, videoId: string): PlaylistFile {
  const data = read(file)
  const list = data.playlists.find((entry) => entry.id === id)
  if (list) list.items = list.items.filter((entry) => entry.videoId !== videoId)
  return write(file, data)
}

/** Move one item one step up or down, so reordering needs no drag machinery. */
export function moveInPlaylist(file: string, id: string, videoId: string, direction: -1 | 1): PlaylistFile {
  const data = read(file)
  const list = data.playlists.find((entry) => entry.id === id)
  if (list) {
    const from = list.items.findIndex((entry) => entry.videoId === videoId)
    const to = from + direction
    if (from !== -1 && to >= 0 && to < list.items.length) {
      const [item] = list.items.splice(from, 1)
      list.items.splice(to, 0, item)
    }
  }
  return write(file, data)
}

/** The shareable text: the same bytes the file export would carry. */
export function encodePlaylist(list: Playlist): string {
  const payload = {
    n: list.name,
    items: list.items.map((item) => ({ v: item.videoId, t: item.title, c: item.channel, d: item.durationSeconds }))
  }
  const packed = zlib.deflateRawSync(Buffer.from(JSON.stringify(payload), 'utf8'), { level: 9 })
  return `${CODE_PREFIX}${packed.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')}`
}

export interface ImportResult {
  playlist: Playlist | null
  imported: number
  skipped: number
  error: string | null
}

/** Import as a copy. Whatever cannot be rebuilt is counted, never dropped in silence. */
export function importPlaylist(file: string, code: string): ImportResult & { data?: PlaylistFile } {
  const raw = code.trim().replace(/^سبيل\s*:\s*/, '').trim()
  if (!raw) return { playlist: null, imported: 0, skipped: 0, error: 'الكود فاضي.' }
  let payload: { n?: string; items?: Array<Record<string, unknown>> }
  try {
    const buffer = Buffer.from(raw.replace(/-/g, '+').replace(/_/g, '/'), 'base64')
    payload = JSON.parse(zlib.inflateRawSync(buffer).toString('utf8')) as typeof payload
  } catch {
    return { playlist: null, imported: 0, skipped: 0, error: 'الكود مش مفهوم. اتأكد إنه اتنسخ كامل.' }
  }
  const incoming = Array.isArray(payload.items) ? payload.items : []
  const items: PlaylistItem[] = []
  let skipped = 0
  for (const entry of incoming) {
    const clean = cleanItem({
      videoId: String(entry['v'] ?? ''),
      title: String(entry['t'] ?? ''),
      channel: String(entry['c'] ?? ''),
      durationSeconds: Number(entry['d'] ?? 0)
    })
    if (clean) items.push(clean)
    else skipped += 1
  }
  const data = read(file)
  const copy: Playlist = {
    id: randomUUID(),
    name: (payload.n ?? 'قائمة مستوردة').trim() || 'قائمة مستوردة',
    createdAt: Date.now(),
    items
  }
  data.playlists.unshift(copy)
  return { playlist: copy, imported: items.length, skipped, error: null, data: write(file, data) }
}
