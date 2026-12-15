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
}

declare global {
  interface Window {
    sabil: any
    SabilNative?: SabilNativeBridge
  }
}

export {}
