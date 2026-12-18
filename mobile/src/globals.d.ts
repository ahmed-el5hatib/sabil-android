declare global {
  interface SabilNativeBridge {
    get(key: string): string | null
    set(key: string, value: string): void
    setDrawerOpen?(open: boolean): void
    setPlayerExpanded?(expanded: boolean): void
    setKeepScreenOn?(on: boolean): void
    webMediaState?(
      title: string,
      subtitle: string,
      playing: boolean,
      positionMs: number,
      durationMs: number,
      speed: number
    ): void
    webMediaStop?(): void
    setTheme?(theme: string): void
    copyText?(text: string): boolean
    saveImage?(dataUrl: string, suggestedName: string): string
    shareImage?(dataUrl: string, suggestedName: string): string
    saveBackupFile?(jsonContent: string, suggestedName: string): string
    isIgnoringBatteryOptimizations?(): boolean
    canScheduleExactAlarms?(): boolean
    requestExactAlarmPermission?(): boolean
    requestIgnoreBatteryOptimizations?(): boolean
    scheduleTestAlarm?(seconds: number): void
    openBatteryOptimizationSettings?(): boolean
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
    playQueueWithVolume?(
      queueJson: string,
      index: number,
      token: number,
      startPositionMs: number,
      volume: number
    ): void
    playerToggle?(): void
    playerNext?(): void
    playerPrevious?(): void
    playerSeek?(positionMs: number): void
    playerSpeed?(speed: number): void
    playerVolume?(volume: number): void
    playerStop?(): void
    playerState?(): string
    lastPlaybackState?(): string
    requestLocation?(): void
    startCompass?(): void
    stopCompass?(): void
    scheduleAlarms?(alarmsJson: string): void
    stopAdhan?(): void
    isAdhanRinging?(): boolean
    setTasbihActive?(active: boolean): void
    setMushafFullActive?(active: boolean): void
    setImmersiveMode?(on: boolean): void
    updateWidgetSummary?(summaryJson: string): void
    consumeNativeMarkedPrayers?(): string
    vibrateShort?(): void
    vibrateMilestone?(): void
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
      mushafMeta: () => Promise<unknown>
      positions: () => Promise<Array<{ videoId: string; seconds: number }>>
      adhkar: () => Promise<import('@core/src/shared/types').AdhkarCategory[]>
      libraryInfo: (bookId?: import('@core/src/shared/types').HadithBookId) => Promise<import('@core/src/shared/types').LibraryInfo | null>
      libraryBooks: (bookId?: import('@core/src/shared/types').HadithBookId) => Promise<import('@core/src/shared/types').LibraryBook[]>
      librarySearch: (query: string, bookId?: import('@core/src/shared/types').HadithBookId) => Promise<import('@core/src/shared/types').LibrarySearchResult>
      libraryHadith: (n: number, bookId?: import('@core/src/shared/types').HadithBookId) => Promise<import('@core/src/shared/types').LibraryHadith | null>
      libraryBook: (book: number, bookId?: import('@core/src/shared/types').HadithBookId) => Promise<import('@core/src/shared/types').LibraryHadith[]>
      tafsirAyah: (bookId: import('@core/src/shared/types').TafsirBookId, sura: number, aya: number) => Promise<import('@core/src/shared/types').TafsirAyahResult>
      tafsirSura: (bookId: import('@core/src/shared/types').TafsirBookId, sura: number) => Promise<{ ayahs: string[]; missing?: boolean }>
      tafsirSearch: (bookId: import('@core/src/shared/types').TafsirBookId, query: string) => Promise<import('@core/src/shared/types').TafsirSearchResult>
      reflections: () => Promise<import('@core/src/shared/types').Reflection[]>
      reflectionSave: (entry: import('@core/src/shared/types').Reflection) => Promise<import('@core/src/shared/types').Reflection[]>
      reflectionDelete: (key: string) => Promise<import('@core/src/shared/types').Reflection[]>
      rssLessons?: (
        rssUrl: string,
        limit?: number,
        force?: boolean
      ) => Promise<Array<{ videoId: string; title: string; durationSeconds: number | null; url: string; audioUrl?: string | null }>>
      archiveLessons?: (
        archiveId: string,
        limit?: number,
        force?: boolean
      ) => Promise<Array<{ videoId: string; title: string; durationSeconds: number | null; url: string; audioUrl?: string | null }>>
      /**
       * The subscription calls the shared components use. Their payload types are
       * the desktop's; typing the callback parameter here is what stops the core
       * from being judged by the phone's looser surface (TS7006 on implicit any).
       */
      proseInfo: () => Promise<import('@core/src/shared/types').ProseBookInfo>
      proseChapters: () => Promise<Array<{ index: number; volume: string; title: string }>>
      proseChapter: (index: number) => Promise<import('@core/src/shared/types').ProseChapter | null>
      proseSearch: (
        query: string
      ) => Promise<{ total?: number; hits?: import('@core/src/shared/types').ProseChapterHit[] }>
      mushafVerseMarks: () => Promise<{ marks?: Array<{ sura: number; aya: number; page: number }> }>
      mushafVerseMark: (
        sura: number,
        aya: number,
        page: number
      ) => Promise<{ marks?: Array<{ sura: number; aya: number; page: number }> }>
      radioStatus: () => Promise<{ status?: Record<string, boolean> }>
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      onJobs: (fn: (payload: any) => void) => void
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      onTools: (fn: (payload: any) => void) => void
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      onUpdate: (fn: (payload: any) => void) => void
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      onToolProgress: (fn: (payload: any) => void) => void
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      [key: string]: any
    }
    __sabilUpdate?: ((json: string) => void) | null
    __sabilUpdateStatus?: ((json: string) => void) | null
    __sabilCloseDrawer?: (() => void) | null
    __sabilMinimizePlayer?: (() => void) | null
    __sabilWebMediaCmd?: ((cmd: string, arg?: number) => void) | null
    __sabilLocationResult?: ((json: string) => void) | null
    __sabilCompassHeading?: ((deg: number, acc?: number) => void) | null
    __sabilNavigate?: ((query: string) => void) | null
    __sabilTasbihStep?: (() => void) | null
    __sabilExitMushafFull?: (() => void) | null
    __sabilMushafTurn?: ((delta: number) => void) | null
  }
}

export {}
