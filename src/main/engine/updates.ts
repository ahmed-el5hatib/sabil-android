/**
 * Updating itself, quietly.
 *
 * The app checks the releases we publish, downloads in the background, and then
 * waits: nothing restarts under the person, and nothing interrupts a lesson.
 * A failed check is silent, because a network that is down is not news.
 */
import { app } from 'electron'
import { autoUpdater } from 'electron-updater'
import { bi } from '../../shared/i18n-error.js'

export type UpdateStatus = 'idle' | 'checking' | 'downloading' | 'ready' | 'error' | 'portable' | 'dev'

export interface UpdateState {
  status: UpdateStatus
  version: string | null
  percent: number | null
  /** A portable copy cannot replace itself, and the app says so plainly. */
  portable: boolean
}

const HOURS = 4

let state: UpdateState = { status: 'idle', version: null, percent: null, portable: false }
let timer: NodeJS.Timeout | null = null
let onState: ((next: UpdateState) => void) | null = null

function isPortable(): boolean {
  return Boolean(process.env['PORTABLE_EXECUTABLE_DIR'] || process.env['PORTABLE_EXECUTABLE_FILE'])
}

function publish(next: Partial<UpdateState>): void {
  state = { ...state, ...next }
  onState?.(state)
}

export function updateState(): UpdateState {
  return state
}

export function initUpdates(listener: (next: UpdateState) => void): void {
  onState = listener
  const portable = isPortable()
  state = { status: 'idle', version: null, percent: null, portable }

  if (!app.isPackaged) {
    publish({ status: 'dev' })
    return
  }
  if (portable) {
    // Say it once, plainly, instead of a version that silently never updates.
    publish({ status: 'portable' })
    return
  }

  // A fixed address for the desktop feed. The GitHub provider reads the repo's
  // atom feed and takes whatever tag is newest, and the newest tag here can be
  // an Android build that carries no latest.yml, which would leave every
  // installed copy checking forever and never finding anything. The rolling
  // tag below is published by the desktop workflow on every release.
  autoUpdater.setFeedURL({
    provider: 'generic',
    url: 'https://github.com/ahmed-el5hatib/sabil-app/releases/download/desktop-latest/'
  })

  autoUpdater.autoDownload = true
  autoUpdater.autoInstallOnAppQuit = false
  autoUpdater.allowPrerelease = false

  autoUpdater.on('checking-for-update', () => publish({ status: 'checking' }))
  autoUpdater.on('update-available', (info) => publish({ status: 'downloading', version: info.version, percent: 0 }))
  autoUpdater.on('download-progress', (progress) => publish({ status: 'downloading', percent: Math.round(progress.percent) }))
  autoUpdater.on('update-downloaded', (info) => publish({ status: 'ready', version: info.version, percent: 100 }))
  autoUpdater.on('update-not-available', () => publish({ status: 'idle', version: null, percent: null }))
  // A check that fails is not something to put on screen.
  autoUpdater.on('error', () => publish({ status: state.status === 'ready' ? 'ready' : 'idle' }))

  const check = (): void => {
    void autoUpdater.checkForUpdates().catch(() => publish({ status: state.status === 'ready' ? 'ready' : 'idle' }))
  }
  setTimeout(check, 20_000)
  timer = setInterval(check, HOURS * 60 * 60 * 1000)
}

export function installUpdate(): { ok: boolean; message?: string } {
  if (state.status !== 'ready') {
    return { ok: false, message: bi('مفيش تحديث جاهز دلوقتي.', 'no update ready') }
  }
  setImmediate(() => autoUpdater.quitAndInstall(false, true))
  return { ok: true }
}

export function stopUpdates(): void {
  if (timer) clearInterval(timer)
  timer = null
}
