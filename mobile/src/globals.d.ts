/**
 * The phone is not Electron: the renderer's `window.sabil` is filled in here by
 * src/api.ts, and the Android shell exposes a tiny storage bridge. The desktop
 * components are imported as they are, so this declaration stays loose on
 * purpose — the shape they use is the shape api.ts implements.
 */
interface SabilNativeBridge {
  /** A stored string, or null. Backed by SharedPreferences on the phone. */
  get(key: string): string | null
  set(key: string, value: string): void
  /** Open a link in the phone's browser or the YouTube app. */
  open(url: string): void
  /** Ask GitHub Releases for a newer build; the answer comes back through window.__sabilUpdate. */
  checkUpdate?(): void
  /** So Android's back button closes the drawer before it closes the app. */
  setDrawerOpen?(open: boolean): void
  /** The version Android has installed, which is what the updater compares. */
  appVersion?(): string
  /** Files kept on the phone. */
  downloadStart?(url: string, name: string): void
  downloadList?(): string
  downloadHas?(name: string): boolean
  downloadPath?(name: string): string
  downloadRemove?(name: string): void
  /** A small HTTPS GET answered natively, so the page needs no CORS. */
  httpGet?(url: string): string
  /** Playback: the page sends commands, the foreground service owns the truth. */
  playQueue?(queueJson: string, index: number): void
  playerToggle?(): void
  playerNext?(): void
  playerPrevious?(): void
  playerSeek?(positionMs: number): void
  playerSpeed?(speed: number): void
  playerStop?(): void
  playerState?(): string
  /** What the shell logged while starting: the About screen shows it. */
  diagnostics?(): string
  /** False when the app fell back to file://, where audio will not start. */
  playbackFromServer?(): boolean
}

declare global {
  interface Window {
    sabil: any
    SabilNative?: SabilNativeBridge
    /** The shell answers the update check here. */
    __sabilUpdate?: ((json: string) => void) | null
    /** The shell asks the app to close the drawer when back is pressed. */
    __sabilCloseDrawer?: (() => void) | null
  }
}

export {}
