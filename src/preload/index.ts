import { contextBridge, ipcRenderer } from 'electron'
import type {
  AppState,
  Channel,
  ChannelLessons,
  DownloadJob,
  DownloadRequest,
  DuaCategory,
  SaveResult,
  PlaybackPosition,
  Settings,
  StreamSource,
  ToolProgress,
  ToolState,
  WirdDay
} from '../shared/ipc.js'

const api = {
  /** SABIL_TAB=lessons opens the window on that tab, for screenshots and demos. */
  initialTab: process.env['SABIL_TAB'] ?? null,
  /** SABIL_PLAY=<videoId> opens the player on that lesson, for screenshots. */
  autoPlay: process.env['SABIL_PLAY'] ?? null,
  /** SABIL_PLAY_LOCAL=<file> plays that file through the player, for checks. */
  localTest: process.env['SABIL_PLAY_LOCAL'] ?? null,
  state: (): Promise<AppState> => ipcRenderer.invoke('sabil:state'),
  wird: (): Promise<WirdDay> => ipcRenderer.invoke('sabil:wird'),
  duas: (): Promise<DuaCategory[]> => ipcRenderer.invoke('sabil:duas'),
  channels: (): Promise<Channel[]> => ipcRenderer.invoke('sabil:channels'),
  addChannel: (input: string): Promise<Channel[]> => ipcRenderer.invoke('sabil:channel-add', input),
  removeChannel: (id: string): Promise<Channel[]> => ipcRenderer.invoke('sabil:channel-remove', id),
  lessons: (channelId: string, force?: boolean): Promise<ChannelLessons> =>
    ipcRenderer.invoke('sabil:lessons', channelId, force === true),
  jobs: (): Promise<DownloadJob[]> => ipcRenderer.invoke('sabil:jobs'),
  startDownload: (request: DownloadRequest): Promise<DownloadJob> => ipcRenderer.invoke('sabil:download-start', request),
  stopDownload: (id: string) => ipcRenderer.invoke('sabil:download-stop', id),
  retryDownload: (id: string) => ipcRenderer.invoke('sabil:download-retry', id),
  removeDownload: (id: string) => ipcRenderer.invoke('sabil:download-remove', id),
  clearDownloads: () => ipcRenderer.invoke('sabil:downloads-clear'),
  reveal: (id: string): Promise<{ ok: boolean }> => ipcRenderer.invoke('sabil:reveal', id),
  openFile: (id: string): Promise<{ ok: boolean }> => ipcRenderer.invoke('sabil:open-file', id),
  updateSettings: (patch: Partial<Settings>): Promise<Settings> => ipcRenderer.invoke('sabil:settings-update', patch),
  chooseFolder: (): Promise<string | null> => ipcRenderer.invoke('sabil:choose-folder'),
  chooseBinary: (which: 'ytdlp' | 'ffmpeg'): Promise<ToolState | null> =>
    ipcRenderer.invoke('sabil:choose-binary', which),
  tools: (): Promise<ToolState> => ipcRenderer.invoke('sabil:tools'),
  dump: process.env['SABIL_DUMP'] === '1',
  startPage: process.env['SABIL_MUSHAF_PAGE'] ?? null,
  reportDump: (payload: unknown) => ipcRenderer.invoke('sabil:dump', payload),
  reciters: () => ipcRenderer.invoke('sabil:reciters'),
  series: () => ipcRenderer.invoke('sabil:series'),
  wirdLog: () => ipcRenderer.invoke('sabil:wird-log'),
  wirdToggle: (dateKey: string, item: string, done: boolean) =>
    ipcRenderer.invoke('sabil:wird-toggle', dateKey, item, done),
  khatmas: () => ipcRenderer.invoke('sabil:khatmas'),
  khatmaCreate: (name: string, parts: number, names: string[]) =>
    ipcRenderer.invoke('sabil:khatma-create', name, parts, names),
  khatmaDelete: (id: string) => ipcRenderer.invoke('sabil:khatma-delete', id),
  khatmaPage: (khatmaId: string, partId: string, page: number, isRead: boolean) =>
    ipcRenderer.invoke('sabil:khatma-page', khatmaId, partId, page, isRead),
  khatmaCode: (khatmaId: string, partId: string) => ipcRenderer.invoke('sabil:khatma-code', khatmaId, partId),
  khatmaApply: (khatmaId: string, code: string) => ipcRenderer.invoke('sabil:khatma-apply', khatmaId, code),
  lessonsIndex: () => ipcRenderer.invoke('sabil:lessons-index'),
  suraPages: () => ipcRenderer.invoke('sabil:sura-pages'),
  playlists: () => ipcRenderer.invoke('sabil:playlists'),
  playlistCreate: (name: string) => ipcRenderer.invoke('sabil:playlist-create', name),
  playlistRename: (id: string, name: string) => ipcRenderer.invoke('sabil:playlist-rename', id, name),
  playlistDelete: (id: string) => ipcRenderer.invoke('sabil:playlist-delete', id),
  playlistAdd: (id: string, item: unknown) => ipcRenderer.invoke('sabil:playlist-add', id, item),
  playlistRemove: (id: string, videoId: string) => ipcRenderer.invoke('sabil:playlist-remove', id, videoId),
  playlistMove: (id: string, videoId: string, direction: number) =>
    ipcRenderer.invoke('sabil:playlist-move', id, videoId, direction),
  playlistCode: (id: string) => ipcRenderer.invoke('sabil:playlist-code', id),
  playlistImport: (code: string) => ipcRenderer.invoke('sabil:playlist-import', code),
  recitePlan: (editionId: string, sura: number, ayahCount: number) =>
    ipcRenderer.invoke('sabil:recite-plan', editionId, sura, ayahCount),
  reciteDownload: (editionId: string, sura: number, ayahCount: number) =>
    ipcRenderer.invoke('sabil:recite-download', editionId, sura, ayahCount),
  updateState: () => ipcRenderer.invoke('sabil:update-state'),
  installUpdate: () => ipcRenderer.invoke('sabil:update-install'),
  onUpdate: (listener: (state: unknown) => void) => {
    const handler = (_event: unknown, state: unknown): void => listener(state)
    ipcRenderer.on('sabil:update', handler)
    return () => ipcRenderer.removeListener('sabil:update', handler)
  },
  mushafMeta: () => ipcRenderer.invoke('sabil:mushaf-meta'),
  mushafPage: (page: number) => ipcRenderer.invoke('sabil:mushaf-page', page),
  mushafOpen: (page: number) => ipcRenderer.invoke('sabil:mushaf-open', page),
  mushafBookmark: (page: number) => ipcRenderer.invoke('sabil:mushaf-bookmark', page),
  mushafSearch: (query: string) => ipcRenderer.invoke('sabil:mushaf-search', query),
  stream: (input: { videoId: string; kind: 'audio' | 'video' }): Promise<StreamSource> =>
    ipcRenderer.invoke('sabil:stream', input),
  positions: (): Promise<PlaybackPosition[]> => ipcRenderer.invoke('sabil:positions'),
  savePosition: (position: PlaybackPosition) => ipcRenderer.invoke('sabil:position-set', position),
  clearPosition: (videoId: string) => ipcRenderer.invoke('sabil:position-clear', videoId),
  installTool: (which: 'ytdlp' | 'ytdlp-newest' | 'ffmpeg'): Promise<ToolState> => ipcRenderer.invoke('sabil:install-tool', which),
  saveImage: (dataUrl: string, suggestedName: string): Promise<SaveResult> =>
    ipcRenderer.invoke('sabil:save-image', dataUrl, suggestedName),
  openExternal: (url: string): Promise<{ ok: boolean }> => ipcRenderer.invoke('sabil:open-external', url),
  onJobs: (cb: (jobs: DownloadJob[]) => void) => {
    const listener = (_event: unknown, jobs: DownloadJob[]): void => cb(jobs)
    ipcRenderer.on('sabil:jobs', listener)
    return () => ipcRenderer.removeListener('sabil:jobs', listener)
  },
  onTools: (cb: (tools: ToolState) => void) => {
    const listener = (_event: unknown, tools: ToolState): void => cb(tools)
    ipcRenderer.on('sabil:tools', listener)
    return () => ipcRenderer.removeListener('sabil:tools', listener)
  },
  onToolProgress: (cb: (progress: ToolProgress) => void) => {
    const listener = (_event: unknown, progress: ToolProgress): void => cb(progress)
    ipcRenderer.on('sabil:tool-progress', listener)
    return () => ipcRenderer.removeListener('sabil:tool-progress', listener)
  }
}

export type SabilApi = typeof api

contextBridge.exposeInMainWorld('sabil', api)
