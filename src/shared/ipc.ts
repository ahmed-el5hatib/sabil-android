export type {
  AppState,
  Channel,
  ChannelLessons,
  DownloadJob,
  DownloadRequest,
  DuaCategory,
  JobStatus,
  Lesson,
  PlaybackPosition,
  Quality,
  Settings,
  StreamSource,
  ToolState,
  WirdDay,
  WirdItem
} from './types.js'

export interface ToolProgress {
  tool: string
  received: number
  total: number | null
}

export interface SaveResult {
  ok: boolean
  path?: string
  reason?: string
}
