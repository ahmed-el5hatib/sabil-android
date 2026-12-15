import { randomUUID } from 'node:crypto'
import type { DownloadJob, DownloadRequest, Settings } from '../../shared/types.js'
import { audioSelector, qualitySelector, type AudioChoice, type DownloadPlan } from '../../shared/video-plan.js'
import { downloadVideo, friendlyVideoError, resolveFfmpeg, resolveYtDlp } from './ytdlp.js'

export interface QueueDeps {
  /** Where verified helper binaries live. */
  toolsDir: string
  /** A folder shipped inside the app, when there is one. */
  bundledDir: string | null
  settings: () => Settings
  emit: (jobs: DownloadJob[]) => void
}

/**
 * The download queue.
 *
 * One job is one yt-dlp run: a single lesson, a whole channel or a playlist,
 * at one quality, as video or as audio. The engine underneath is the same one
 * Nazzel uses, so the address rules and the tool verification are the same
 * ones; this only decides what runs and when.
 */
export class DownloadQueue {
  private jobs: DownloadJob[] = []
  private stopped = new Set<string>()
  private running = 0

  constructor(private deps: QueueDeps) {}

  list(): DownloadJob[] {
    return this.jobs.map((job) => ({ ...job }))
  }

  start(request: DownloadRequest): DownloadJob {
    const existing = this.jobs.find(
      (job) => job.url === request.url && job.scope === request.scope && (job.status === 'queued' || job.status === 'running')
    )
    if (existing) return { ...existing }

    const job: DownloadJob = {
      id: randomUUID(),
      url: request.url,
      title: request.title,
      scope: request.scope,
      quality: request.quality,
      audioOnly: request.audioOnly,
      status: 'queued',
      downloaded: 0,
      total: null,
      speed: 0,
      etaSeconds: null,
      filePath: null,
      error: null,
      log: [],
      createdAt: Date.now(),
      finishedAt: null
    }
    this.jobs.unshift(job)
    this.publish()
    void this.pump()
    return { ...job }
  }

  stop(id: string): void {
    this.stopped.add(id)
    const job = this.jobs.find((item) => item.id === id)
    if (!job) return
    if (job.status === 'queued') {
      job.status = 'stopped'
      job.finishedAt = Date.now()
    }
    this.publish()
  }

  retry(id: string): void {
    const job = this.jobs.find((item) => item.id === id)
    if (!job) return
    this.stopped.delete(id)
    job.status = 'queued'
    job.error = null
    job.downloaded = 0
    job.total = null
    job.speed = 0
    job.etaSeconds = null
    job.finishedAt = null
    this.publish()
    void this.pump()
  }

  remove(id: string): void {
    this.stopped.add(id)
    this.jobs = this.jobs.filter((job) => job.id !== id)
    this.publish()
  }

  clearFinished(): void {
    this.jobs = this.jobs.filter((job) => job.status === 'queued' || job.status === 'running')
    this.publish()
  }

  private publish(): void {
    this.deps.emit(this.list())
  }

  private async pump(): Promise<void> {
    const settings = this.deps.settings()
    while (this.running < settings.maxConcurrent) {
      const next = this.jobs.filter((job) => job.status === 'queued').pop()
      if (!next) return
      this.running++
      void this.run(next).finally(() => {
        this.running--
        void this.pump()
      })
    }
  }

  private async run(job: DownloadJob): Promise<void> {
    const settings = this.deps.settings()
    job.status = 'running'
    this.publish()

    try {
      const tool = await resolveYtDlp({
        configuredPath: settings.ytdlpPath,
        toolsDir: this.deps.toolsDir,
        bundledDir: this.deps.bundledDir
      })
      if (!tool) {
        throw new Error('محرك التنزيل (yt-dlp) مش متثبت. ثبته من الإعدادات وجرّب تاني.')
      }
      const ffmpeg = await resolveFfmpeg(settings.ffmpegPath, this.deps.toolsDir, this.deps.bundledDir)

      const audio: AudioChoice | null = job.audioOnly
        ? ffmpeg
          ? { format: 'mp3', bitrateKbps: 192 }
          : { format: 'native', bitrateKbps: 0 }
        : null
      const selector = audio ? (audioSelector(audio) ?? 'bestaudio/best') : qualitySelector(job.quality)
      const plan: DownloadPlan = { scope: job.scope, audio }

      const result = await downloadVideo({
        url: job.url,
        destDir: settings.downloadDir,
        selector,
        plan,
        tool,
        ffmpegPath: ffmpeg,
        cookiesFromBrowser: settings.cookiesFromBrowser,
        onProgress: (update) => {
          job.downloaded = update.downloaded
          job.total = update.total
          job.speed = update.speed
          job.etaSeconds = update.etaSeconds
          this.publish()
        },
        onLog: (line) => {
          job.log = [...job.log.slice(-40), line]
        },
        shouldStop: () => this.stopped.has(job.id)
      })

      if (result.stopped) {
        job.status = 'stopped'
      } else {
        job.status = 'done'
        job.filePath = result.filePath
        job.downloaded = job.total ?? job.downloaded
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err)
      job.error = friendlyVideoError(message)
      job.status = this.stopped.has(job.id) ? 'stopped' : 'failed'
    } finally {
      job.finishedAt = Date.now()
      job.speed = 0
      this.publish()
    }
  }
}
