import { app, BrowserWindow, Menu, dialog, ipcMain, nativeTheme, session, shell } from 'electron'
import * as fs from 'node:fs'
import * as path from 'node:path'
import channelSeed from '../shared/content/channels.json'
import wirdData from '../shared/content/wird.json'
import duasData from '../shared/content/duas.json'
import type {
  AppState,
  Channel,
  ChannelLessons,
  DownloadJob,
  DownloadRequest,
  DuaCategory,
  PlaybackPosition,
  Settings,
  ToolState,
  WirdDay,
  WirdItem
} from '../shared/types.js'
import { DownloadQueue } from './engine/queue.js'
import { LESSONS_CACHE_VERSION, describeChannel, fetchChannelLessons } from './engine/lessons.js'
import { installFfmpeg, installYtDlp, installYtDlpNewest } from './engine/install-tools.js'
import { prepareMedia } from './engine/stream.js'
import { toolTrust } from './engine/tool-integrity.js'
import { bi, splitBi } from '../shared/i18n-error.js'
import { normalizeSettings, readJson, writeJson } from './engine/store.js'
import { resolveFfmpeg, resolveYtDlp } from './engine/ytdlp.js'

const APP_NAME = 'سبيل'
const LESSON_CACHE_MS = 30 * 60 * 1000

let window: BrowserWindow | null = null

const userData = () => app.getPath('userData')
const toolsDir = (): string => path.join(userData(), 'bin')
const settingsFile = (): string => path.join(userData(), 'settings.json')
const channelsFile = (): string => path.join(userData(), 'channels.json')
const lessonsCacheFile = (): string => path.join(userData(), 'lessons-cache.json')
const positionsFile = (): string => path.join(userData(), 'playback.json')
const bundledDir = (): string | null => (app.isPackaged ? path.join(process.resourcesPath, 'bin') : null)

/** A folder the app owns, with a name that makes sense on every platform. */
function defaultDownloadDir(): string {
  return path.join(app.getPath('documents'), 'Sabil')
}

/** Cream is the default; the theme setting drives the window, not the OS. */
function applyTheme(next: Settings): void {
  nativeTheme.themeSource = next.theme === 'dark' ? 'dark' : next.theme === 'system' ? 'system' : 'light'
}

function settings(): Settings {
  return normalizeSettings(readJson<Partial<Settings>>(settingsFile(), {}), defaultDownloadDir())
}

function saveSettings(patch: Partial<Settings>): Settings {
  const next = normalizeSettings({ ...settings(), ...patch }, defaultDownloadDir())
  writeJson(settingsFile(), next)
  return next
}

/* --------------------------------------------------------------- channels */

interface SeedChannel {
  id?: string
  name: string
  url?: string
  channelId?: string
  verified?: boolean
  note?: string | null
  addedAt?: number
}

/**
 * The channel list is data, not code.
 *
 * The seed file that ships with the app names the sheikhs whose channels are
 * still being checked; each one carries `verified: false` and no address, so
 * nothing is presented as theirs until it has been established. Channels the
 * person adds themselves live in their own file and are marked the same way.
 */
function channels(): Channel[] {
  const seed = (channelSeed.channels as SeedChannel[]).map((entry, index) => ({
    id: entry.id ?? `seed-${index}`,
    name: entry.name,
    url: entry.url ?? '',
    channelId: entry.channelId ?? null,
    verified: entry.verified === true,
    note: entry.note ?? (entry.verified === true ? null : 'لسه بيتحقق'),
    addedAt: entry.addedAt ?? 0
  }))
  const mine = readJson<Channel[]>(channelsFile(), [])
  return [...seed, ...mine.filter((channel) => channel && channel.id)]
}

function saveChannel(channel: Channel): Channel[] {
  const mine = readJson<Channel[]>(channelsFile(), [])
  const next = [...mine.filter((entry) => entry.id !== channel.id), channel]
  writeJson(channelsFile(), next)
  return channels()
}

function removeChannel(id: string): Channel[] {
  writeJson(
    channelsFile(),
    readJson<Channel[]>(channelsFile(), []).filter((channel) => channel.id !== id)
  )
  return channels()
}

/* ---------------------------------------------------------------- lessons */

interface CacheEntry {
  fetchedAt: number
  lessons: ChannelLessons['lessons']
  /** Which listing format produced this cache; older ones are ignored. */
  version?: number
}

async function lessonsFor(channelId: string, force = false): Promise<ChannelLessons> {
  const channel = channels().find((entry) => entry.id === channelId)
  if (!channel) return { channelId, lessons: [], fetchedAt: null, error: 'القناة دي مش موجودة في القايمة.' }
  if (!channel.url) {
    return { channelId, lessons: [], fetchedAt: null, error: 'القناة دي لسه بتتحقق، ومعلهاش رابط لسه.' }
  }

  const cache = readJson<Record<string, CacheEntry>>(lessonsCacheFile(), {})
  const cached = cache[channelId]
  const fresh = cached && (cached.version ?? 0) === LESSONS_CACHE_VERSION
  if (!force && fresh && Date.now() - cached.fetchedAt < LESSON_CACHE_MS) {
    return { channelId, lessons: cached.lessons, fetchedAt: cached.fetchedAt, error: null }
  }

  const current = settings()
  const tool = await resolveYtDlp({ configuredPath: current.ytdlpPath, toolsDir: toolsDir(), bundledDir: bundledDir() })
  if (!tool) {
    return {
      channelId,
      lessons: cached?.lessons ?? [],
      fetchedAt: cached?.fetchedAt ?? null,
      error: 'التنزيل مش جاهز على الجهاز ده لسه، فمش قادر يجيب الدروس.'
    }
  }

  try {
    const lessons = await fetchChannelLessons(channel, {
      tool,
      cookiesFromBrowser: current.cookiesFromBrowser,
      limit: 20,
      includeShorts: current.showShorts
    })
    cache[channelId] = { fetchedAt: Date.now(), lessons, version: LESSONS_CACHE_VERSION }
    writeJson(lessonsCacheFile(), cache)
    return { channelId, lessons, fetchedAt: cache[channelId].fetchedAt, error: null }
  } catch (err) {
    return {
      channelId,
      lessons: cached?.lessons ?? [],
      fetchedAt: cached?.fetchedAt ?? null,
      error: err instanceof Error ? err.message : String(err)
    }
  }
}

/* ------------------------------------------------------------------ tools */

async function toolState(): Promise<ToolState> {
  const current = settings()
  const tool = await resolveYtDlp({ configuredPath: current.ytdlpPath, toolsDir: toolsDir(), bundledDir: bundledDir() })
  const ffmpeg = await resolveFfmpeg(current.ffmpegPath, toolsDir(), bundledDir())
  const fileName = process.platform === 'win32' ? 'yt-dlp.exe' : 'yt-dlp'
  return {
    ytdlp: {
      available: Boolean(tool),
      path: tool?.path ?? null,
      version: tool?.version ?? null,
      how: tool?.how ? (splitBi(tool.how)?.ar ?? tool.how) : null,
      trust: await toolTrust(toolsDir(), fileName)
    },
    ffmpeg: { available: Boolean(ffmpeg), path: ffmpeg }
  }
}

/* ------------------------------------------------------------------ wird */

const MS_PER_DAY = 86_400_000
const WIRD_ANCHOR = Date.UTC(2026, 0, 1)

function dateKey(now = new Date()): string {
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
}

function dayNumber(now = new Date()): number {
  const today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate())
  return Math.floor((today - WIRD_ANCHOR) / MS_PER_DAY)
}

const verses = wirdData.verses as WirdItem[]
const adhkar = wirdData.adhkar as WirdItem[]
const dailyDuas = wirdData.duas as WirdItem[]
const duaCategories = duasData.categories as DuaCategory[]

function pick<T>(list: T[], index: number): T {
  const at = ((index % list.length) + list.length) % list.length
  return list[at]
}

function wirdToday(): WirdDay {
  const day = dayNumber()
  return {
    dateKey: dateKey(),
    verse: pick(verses, day),
    dhikr: pick(adhkar, day),
    dua: pick(dailyDuas, Math.floor(day / 2))
  }
}

/* ----------------------------------------------------------------- queue */

const queue = new DownloadQueue({
  toolsDir: toolsDir(),
  bundledDir: bundledDir(),
  settings,
  emit: (jobs: DownloadJob[]) => window?.webContents.send('sabil:jobs', jobs)
})

/* ------------------------------------------------------------------- ipc */

async function appState(): Promise<AppState> {
  return {
    settings: settings(),
    tools: await toolState(),
    channels: channels(),
    version: app.getVersion(),
    platform: process.platform
  }
}

function registerIpc(): void {
  ipcMain.handle('sabil:state', () => appState())
  ipcMain.handle('sabil:wird', () => wirdToday())
  ipcMain.handle('sabil:duas', () => duaCategories)
  ipcMain.handle('sabil:channels', () => channels())
  ipcMain.handle('sabil:channel-add', async (_event, input: string) => {
    const current = settings()
    const tool = await resolveYtDlp({ configuredPath: current.ytdlpPath, toolsDir: toolsDir(), bundledDir: bundledDir() })
    if (!tool) throw new Error('محرك التنزيل مش متثبت. ثبته من الإعدادات الأول.')
    const channel = await describeChannel(input, tool)
    return saveChannel(channel)
  })
  ipcMain.handle('sabil:channel-remove', (_event, id: string) => removeChannel(id))
  ipcMain.handle('sabil:lessons', (_event, channelId: string, force?: boolean) => lessonsFor(channelId, force === true))

  ipcMain.handle('sabil:jobs', () => queue.list())
  ipcMain.handle('sabil:download-start', (_event, request: DownloadRequest) => queue.start(request))
  ipcMain.handle('sabil:download-stop', (_event, id: string) => queue.stop(id))
  ipcMain.handle('sabil:download-retry', (_event, id: string) => queue.retry(id))
  ipcMain.handle('sabil:download-remove', (_event, id: string) => queue.remove(id))
  ipcMain.handle('sabil:downloads-clear', () => queue.clearFinished())
  ipcMain.handle('sabil:reveal', (_event, id: string) => {
    const job = queue.list().find((item) => item.id === id)
    if (job?.filePath) shell.showItemInFolder(job.filePath)
    return { ok: Boolean(job?.filePath) }
  })
  ipcMain.handle('sabil:open-file', async (_event, id: string) => {
    const job = queue.list().find((item) => item.id === id)
    if (!job?.filePath) return { ok: false }
    const error = await shell.openPath(job.filePath)
    return { ok: !error, reason: error || undefined }
  })

  applyTheme(settings())

  ipcMain.handle('sabil:settings-update', async (_event, patch: Partial<Settings>) => {
    const next = saveSettings(patch)
    window?.webContents.send('sabil:tools', await toolState())
    return next
  })
  // Where each lesson stopped, newest first. Kept on the device only.
  ipcMain.handle('sabil:positions', () => {
    const list = readJson<PlaybackPosition[]>(positionsFile(), [])
    return list.filter((item) => item && item.videoId && item.seconds > 3).sort((a, b) => b.at - a.at)
  })

  ipcMain.handle('sabil:position-set', (_event, position: PlaybackPosition) => {
    const list = readJson<PlaybackPosition[]>(positionsFile(), []).filter((item) => item.videoId !== position.videoId)
    list.unshift(position)
    writeJson(positionsFile(), list.slice(0, 60))
    return { ok: true }
  })

  ipcMain.handle('sabil:position-clear', (_event, videoId: string) => {
    const list = readJson<PlaybackPosition[]>(positionsFile(), []).filter((item) => item.videoId !== videoId)
    writeJson(positionsFile(), list)
    return { ok: true }
  })

  /** The address our own player loads: a downloaded file if there is one. */
  ipcMain.handle('sabil:stream', async (_event, input: { videoId: string; kind: 'audio' | 'video' }) => {
    const current = settings()
    const tool = await resolveYtDlp({ configuredPath: current.ytdlpPath, toolsDir: toolsDir(), bundledDir: bundledDir() })
    if (!tool) throw new Error(bi('مش قادرين نشغّل حاجة دلوقتي. جرّب تاني بعد شوية.', 'engine missing'))
    const done = queue
      .list()
      .find((job) => job.status === 'done' && job.filePath && job.url.includes(input.videoId))
    if (done?.filePath) {
      return { url: `file://${done.filePath.split('\\').join('/')}`, local: true, kind: input.kind }
    }
    return prepareMedia({
      tool,
      url: `https://www.youtube.com/watch?v=${input.videoId}`,
      videoId: input.videoId,
      kind: input.kind,
      cacheDir: path.join(userData(), 'listen'),
      cookiesFromBrowser: current.cookiesFromBrowser
    })
  })

  ipcMain.handle('sabil:choose-binary', async (_event, which: 'ytdlp' | 'ffmpeg') => {
    const exe = process.platform === 'win32' ? '.exe' : ''
    const result = await dialog.showOpenDialog(window!, {
      title: which === 'ytdlp' ? 'اختار ملف yt-dlp' : 'اختار ملف ffmpeg',
      properties: ['openFile'],
      filters: process.platform === 'win32' ? [{ name: which, extensions: [exe.replace('.', '')] }] : []
    })
    if (result.canceled || !result.filePaths[0]) return null
    saveSettings(which === 'ytdlp' ? { ytdlpPath: result.filePaths[0] } : { ffmpegPath: result.filePaths[0] })
    const state = await toolState()
    window?.webContents.send('sabil:tools', state)
    return state
  })

  ipcMain.handle('sabil:choose-folder', async () => {
    const result = await dialog.showOpenDialog(window!, { properties: ['openDirectory', 'createDirectory'] })
    return result.canceled ? null : (result.filePaths[0] ?? null)
  })

  ipcMain.handle('sabil:tools', () => toolState())
  ipcMain.handle('sabil:install-tool', async (_event, which: 'ytdlp' | 'ytdlp-newest' | 'ffmpeg') => {
    const progress = (received: number, total: number | null): void =>
      window?.webContents.send('sabil:tool-progress', { tool: which, received, total })
    if (which === 'ytdlp') await installYtDlp(toolsDir(), progress)
    else if (which === 'ytdlp-newest') await installYtDlpNewest(toolsDir(), progress)
    else await installFfmpeg(toolsDir(), progress)
    const state = await toolState()
    window?.webContents.send('sabil:tools', state)
    return state
  })

  ipcMain.handle('sabil:save-image', async (_event, dataUrl: string, suggestedName: string) => {
    const target = await dialog.showSaveDialog(window!, {
      defaultPath: path.join(app.getPath('pictures'), suggestedName),
      filters: [{ name: 'PNG', extensions: ['png'] }]
    })
    if (target.canceled || !target.filePath) return { ok: false, reason: 'canceled' }
    const base64 = String(dataUrl).replace(/^data:image\/png;base64,/, '')
    fs.writeFileSync(target.filePath, Buffer.from(base64, 'base64'))
    return { ok: true, path: target.filePath }
  })

  ipcMain.handle('sabil:open-external', async (_event, url: string) => {
    if (!/^https:\/\//i.test(String(url))) return { ok: false }
    await shell.openExternal(url)
    return { ok: true }
  })
}

/* ---------------------------------------------------------------- window */

function createWindow(): void {
  window = new BrowserWindow({
    width: 1120,
    height: 780,
    minWidth: 940,
    minHeight: 640,
    show: false,
    title: APP_NAME,
    backgroundColor: '#14213D',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, '../preload/index.js'),
      sandbox: false,
      contextIsolation: true,
      nodeIntegration: false,
      // The player is a real youtube.com document in its own view. An embed
      // inside a file:// page is refused by YouTube (error 153), and a view
      // that carries its own origin is the honest way to play their content.
      webviewTag: true
    }
  })

  window.once('ready-to-show', () => window?.show())

  // SABIL_SHOT=/path.png saves one screenshot and quits. Used for demos and
  // for checking the window without a person sitting in front of it.
  const shotPath = process.env['SABIL_SHOT']
  const shotDelay = Number(process.env['SABIL_SHOT_DELAY'] ?? 2400)
  if (shotPath) {
    window.webContents.once('did-finish-load', () => {
      setTimeout(() => {
        void window?.webContents.capturePage().then((image) => {
          fs.writeFileSync(shotPath, image.toPNG())
          app.quit()
        })
      }, shotDelay)
    })
  }
  window.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https:\/\//i.test(url)) void shell.openExternal(url)
    return { action: 'deny' }
  })

  const devUrl = process.env['ELECTRON_RENDERER_URL']
  if (devUrl) void window.loadURL(devUrl)
  else void window.loadFile(path.join(__dirname, '../renderer/index.html'))
}

app.setName('Sabil')
// A throwaway profile, so a demo run starts cold instead of reusing state.
if (process.env['SABIL_USER_DATA']) app.setPath('userData', process.env['SABIL_USER_DATA'] as string)
if (process.env['SABIL_THEME'] === 'dark') nativeTheme.themeSource = 'dark'
if (process.env['SABIL_THEME'] === 'light') nativeTheme.themeSource = 'light'

app.whenReady().then(() => {
  Menu.setApplicationMenu(null)

  // YouTube refuses to play an embed that arrives with no referrer (error 153).
  // The player view is a youtube.com document, so it is given one.
  session.defaultSession.webRequest.onBeforeSendHeaders(
    { urls: ['https://www.youtube.com/*', 'https://www.youtube-nocookie.com/*'] },
    (details, callback) => {
      details.requestHeaders['Referer'] = 'https://sabil.app/'
      callback({ requestHeaders: details.requestHeaders })
    }
  )
  registerIpc()
  createWindow()
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})
