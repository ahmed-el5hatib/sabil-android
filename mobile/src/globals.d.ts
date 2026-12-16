declare global {
  interface SabilNativeBridge {
    get(key: string): string | null
    set(key: string, value: string): void
    setDrawerOpen?(open: boolean): void
    setPlayerExpanded?(expanded: boolean): void
    resolveAudioStream?(videoId: string, reqId: number): void
    invalidateAudioStream?(videoId: string): void
    setTheme?(theme: string): void
    copyText?(text: string): boolean
    deflateBase64?(input: string): string
    inflateBase64?(b64: string): string
    diagnostics?(): string
    playbackFromServer?(): boolean
    appVersion?(): string
    checkUpdate?(): void
    checkUpdateQuiet?(): void
    installUpdate?(): void
    thumbCacheBytes?(): number
    clearThumbCache?(): void
    downloadStart?(url: string, name: string): void
    downloadStartMeta?(url: string, name: string, title: string, subtitle: string): void
    downloadCancel?(name: string): void
    downloadRetry?(name: string): void
    downloadList?(): string
    downloadTotalBytes?(): number
    downloadHas?(name: string): boolean
    downloadPath?(name: string): string
    downloadRemove?(name: string): void
    httpGet?(url: string): string
    playQueue?(queueJson: string, index: number): void
    playQueueAt?(queueJson: string, index: number, token: number, startPositionMs: number): void
    playerToggle?(): void
    playerNext?(): void
    playerPrevious?(): void
    playerSeek?(positionMs: number): void
    playerSpeed?(speed: number): void
    playerStop?(): void
    playerState?(): string
    lastPlaybackState?(): string
  }

  namespace NodeJS {
    type Platform = string
  }

  interface Window {
    SabilNative?: SabilNativeBridge
    sabil: {
      thumb: (videoId: string) => Promise<string | null>
      seriesThumb: (playlistId: string) => Promise<string | null>
      mushafPage: (n: number) => Promise<unknown>
      mushafBookmark: (page: number) => Promise<unknown>
      positions: () => Promise<Array<{ videoId: string; seconds: number }>>
      rssLessons?: (
        rssUrl: string,
        limit?: number,
        force?: boolean
      ) => Promise<Array<{ videoId: string; title: string; durationSeconds: number | null; url: string; audioUrl?: string | null }>>
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      [key: string]: any
    }
    __sabilUpdate?: ((json: string) => void) | null
    __sabilUpdateStatus?: ((json: string) => void) | null
    __sabilCloseDrawer?: (() => void) | null
    __sabilMinimizePlayer?: (() => void) | null
    __sabilAudioResolved?: ((reqId: number, json: string) => void) | null
  }
}

export {}
