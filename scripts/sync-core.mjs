#!/usr/bin/env node
/**
 * Pulls and verifies the single-source shared core from ahmed-el5hatib/sabil-app.
 *
 * The Android repository never commits a second copy of the shared data layer,
 * numeral rules, content files, or shared components. Instead, `core-lock.json`
 * pins an exact commit SHA (or tag) and SHA-256 digest for every synced file.
 *
 * Usage:
 *   node scripts/sync-core.mjs                         # sync into core/ & verify SHA-256
 *   node scripts/sync-core.mjs --source ../Sabil       # sync from local sabil-app checkout (must match pinned commit!)
 *   node scripts/sync-core.mjs --check                 # verify existing core/ matches core-lock.json
 *   node scripts/sync-core.mjs --update --source ../Sabil  # refresh core-lock.json from a clean sabil-app commit
 */
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import * as fs from 'node:fs'
import * as os from 'node:os'
import * as path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const LOCK_PATH = path.join(ROOT, 'core-lock.json')
const CORE_DIR = path.join(ROOT, 'core')
const DEFAULT_REPO = 'https://github.com/ahmed-el5hatib/sabil-app.git'

const CORE_FILES = [
  'src/renderer/src/components/DownloadTray.tsx',
  'src/renderer/src/components/EmptyState.tsx',
  'src/renderer/src/components/Interests.tsx',
  'src/renderer/src/components/Lessons.tsx',
  'src/renderer/src/components/LiveRegion.tsx',
  'src/renderer/src/components/Playlists.tsx',
  'src/renderer/src/components/Settings.tsx',
  'src/renderer/src/components/SkeletonRows.tsx',
  'src/renderer/src/components/Sources.tsx',
  'src/renderer/src/components/Tilawat.tsx',
  'src/renderer/src/components/UpdateLine.tsx',

  'src/renderer/src/assets/fonts/AmiriQuran-OFL.txt',
  'src/renderer/src/assets/fonts/Cairo-OFL.txt',
  'src/renderer/src/assets/fonts/ArefRuqaa-OFL.txt',
  'docs/arabic-numbers.md',
  'scripts/build-library.mjs',
  'src/shared/arabic.ts',
  'src/shared/adhkar-log.ts',
  'src/shared/lessons-order.ts',
  'src/shared/sources.ts',
  'src/shared/tool-sources.ts',
  'src/shared/video-plan.ts',

  'src/shared/archive.ts',
  'src/shared/backup.ts',
  'src/shared/channels.ts',
  'src/shared/companion.ts',
  'src/shared/directory.ts',
  'src/shared/ebooks.ts',
  'src/shared/hijri.ts',
  'src/shared/i18n-error.ts',
  'src/shared/ibtihalat.ts',
  'src/shared/ipc.ts',
  'src/shared/khatma.ts',
  'src/shared/lesson-notes.ts',
  'src/shared/library-core.ts',
  'src/shared/mushaf.ts',
  'src/shared/numerals.ts',
  'src/shared/playlists.ts',
  'src/shared/prayer.ts',
  'src/shared/radio.ts',
  'src/shared/rss.ts',
  'src/shared/settings.ts',
  'src/shared/stats.ts',
  'src/shared/types.ts',
  'src/shared/wird.ts',
  'src/shared/worship.ts',
  'src/shared/content/adhkar.json',
  'src/shared/content/channels.json',
  'src/shared/content/duas.json',
  'src/shared/content/names99.json',
  'src/shared/content/qisas.json',
  'src/shared/content/quran.json',
  'src/shared/content/reciters.json',
  'src/shared/content/series.json',
  'src/shared/content/sura-names.json',
  'src/shared/content/wird.json',
  'src/renderer/src/assets/fonts/ArefRuqaa-Regular.ttf',
  'src/renderer/src/assets/fonts/AmiriQuran-Regular.ttf',
  'src/renderer/src/assets/fonts/Cairo.ttf',
  'src/renderer/src/assets/adhan/rais.mp3',
  'src/renderer/src/assets/adhan/zaubaidi.mp3',
  'src/renderer/src/assets/adhan/basrawi.mp3',
  'src/renderer/src/assets/adhan/khouj.mp3',
  'src/shared/history.ts',
  'src/shared/content/umm-al-qura.ts',
  'src/renderer/src/components/PrayerHistory.tsx',
  'src/renderer/src/lib/adhan-engine.ts',
  // adhan-engine بيستوردها، فلازم تتزامن معاه
  'src/renderer/src/lib/widget-summary.ts',
  'src/renderer/src/lib/arabic.ts',
  'src/renderer/src/lib/qcf4-pages.ts',
  'src/renderer/src/lib/qcf4-fonts.ts',
  'src/renderer/src/lib/mushaf-spread.ts',
  'src/renderer/src/components/QcfPage.tsx',
  'src/shared/qcf4.ts',
  'src/renderer/src/lib/format.ts',
  'src/renderer/src/styles.css',
  'src/renderer/src/components/Adhkari.tsx',
  'src/renderer/src/components/DownloadDialog.tsx',
  'src/renderer/src/components/Duas.tsx',
  'src/renderer/src/components/ErrorBoundary.tsx',
  'src/renderer/src/components/Home.tsx',
  'src/renderer/src/components/Ibtihalat.tsx',
  'src/renderer/src/components/Khatma.tsx',
  'src/renderer/src/components/Landing.tsx',
  'src/renderer/src/components/Library.tsx',
  'src/renderer/src/components/Logo.tsx',
  'src/renderer/src/components/Mushaf.tsx',
  'src/renderer/src/components/MyBooks.tsx',
  'src/renderer/src/components/Num.tsx',
  'src/renderer/src/components/Player.tsx',
  'src/renderer/src/components/Radio.tsx',
  'src/renderer/src/components/Salati.tsx',
  'src/renderer/src/components/Search.tsx',
  'src/renderer/src/components/ShareCard.tsx',
  'src/renderer/src/components/Thumb.tsx'
]

/** مجلدات بتتزامن كاملة (بيانات صفحات QCF4 وخطوطها). */
const CORE_DIRS = ['src/shared/content/qcf4']

function listDirFiles(root, rel) {
  const out = []
  const walk = (sub) => {
    const full = path.join(root, rel, sub)
    for (const entry of fs.readdirSync(full, { withFileTypes: true })) {
      const next = sub ? path.join(sub, entry.name) : entry.name
      if (entry.isDirectory()) walk(next)
      else out.push(path.join(rel, next))
    }
  }
  walk('')
  return out.sort()
}

function fail(message) {
  console.error(`\n[sync-core] FAILED: ${message}\n`)
  process.exit(1)
}

function sha256Buffer(buf) {
  return createHash('sha256').update(buf).digest('hex')
}

function sha256File(filePath) {
  // Normalize CRLF -> LF for text files so hashes match identically across Windows and Linux CI!
  const raw = fs.readFileSync(filePath)
  const ext = path.extname(filePath).toLowerCase()
  if (['.ts', '.tsx', '.js', '.mjs', '.json', '.css', '.md', '.txt'].includes(ext)) {
    const text = raw.toString('utf8').replace(/\r\n/g, '\n')
    return sha256Buffer(Buffer.from(text, 'utf8'))
  }
  return sha256Buffer(raw)
}

function git(cwd, args) {
  return execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim()
}

function parseArgs() {
  const args = process.argv.slice(2)
  let mode = 'sync'
  let source = process.env.SABIL_CORE_SOURCE || null
  for (let i = 0; i < args.length; i++) {
    const arg = args[i]
    if (arg === '--check') mode = 'check'
    else if (arg === '--update') mode = 'update'
    else if (arg === '--source') source = args[++i] || fail('--source requires a directory path')
    else fail(`unknown argument: ${arg}`)
  }
  return { mode, source }
}

function copyAndVerify(sourceRoot, lock) {
  fs.rmSync(CORE_DIR, { recursive: true, force: true })
  const errors = []
  for (const [rel, expectedHash] of Object.entries(lock.files)) {
    const src = path.join(sourceRoot, rel)
    if (!fs.existsSync(src)) {
      errors.push(`MISSING in source: ${rel}`)
      continue
    }
    const actualHash = sha256File(src)
    if (actualHash !== expectedHash) {
      errors.push(`HASH MISMATCH for ${rel}:\n  expected: ${expectedHash}\n  actual:   ${actualHash}`)
      continue
    }
    const dst = path.join(CORE_DIR, rel)
    fs.mkdirSync(path.dirname(dst), { recursive: true })
    fs.copyFileSync(src, dst)
  }
  if (errors.length > 0) {
    fs.rmSync(CORE_DIR, { recursive: true, force: true })
    fail(`Core verification failed (${errors.length} error(s)):\n${errors.join('\n')}`)
  }
  fs.writeFileSync(
    path.join(CORE_DIR, '.core-ref'),
    JSON.stringify({ repo: lock.repo, commit: lock.commit, syncedAt: new Date().toISOString() }, null, 2) + '\n'
  )
}

function runCheck() {
  if (!fs.existsSync(LOCK_PATH)) fail('core-lock.json not found')
  const lock = JSON.parse(fs.readFileSync(LOCK_PATH, 'utf8'))
  if (!fs.existsSync(CORE_DIR)) {
    fail(`core/ directory is missing. Run "node scripts/sync-core.mjs" to pull pinned commit ${lock.commit}.`)
  }
  const refPath = path.join(CORE_DIR, '.core-ref')
  if (!fs.existsSync(refPath)) {
    fail('core/.core-ref is missing. Re-run "node scripts/sync-core.mjs".')
  }
  const refMeta = JSON.parse(fs.readFileSync(refPath, 'utf8'))
  if (refMeta.commit !== lock.commit) {
    fail(`Pinned commit mismatch: core-lock.json expects ${lock.commit}, but core/ holds ${refMeta.commit}.`)
  }
  const errors = []
  for (const [rel, expectedHash] of Object.entries(lock.files)) {
    const dst = path.join(CORE_DIR, rel)
    if (!fs.existsSync(dst)) {
      errors.push(`MISSING: core/${rel}`)
      continue
    }
    const actualHash = sha256File(dst)
    if (actualHash !== expectedHash) {
      errors.push(`MODIFIED / MISMATCH: core/${rel}\n  expected: ${expectedHash}\n  actual:   ${actualHash}`)
    }
  }
  if (errors.length > 0) {
    fail(`Core integrity check failed (${errors.length} error(s)):\n${errors.join('\n')}`)
  }
  console.log(`[sync-core] OK: ${Object.keys(lock.files).length} files verified against commit ${lock.commit.slice(0, 12)}`)
}

function runUpdate(source) {
  const dir = path.resolve(source || path.join(ROOT, '..', 'Sabil'))
  if (!fs.existsSync(path.join(dir, '.git'))) fail(`Not a git repository: ${dir}`)
  const dirty = git(dir, ['status', '--porcelain'])
  if (dirty) fail(`Refusing to update core-lock.json from dirty sabil-app working tree:\n${dirty}`)
  const commit = git(dir, ['rev-parse', 'HEAD'])
  const files = {}
  const allFiles = [...CORE_FILES]
  for (const dirRel of CORE_DIRS) allFiles.push(...listDirFiles(dir, dirRel))
  for (const rel of allFiles) {
    const full = path.join(dir, rel)
    if (!fs.existsSync(full)) fail(`Core file not found in source repo: ${rel}`)
    files[rel] = sha256File(full)
  }
  const lock = {
    repo: DEFAULT_REPO,
    commit,
    files
  }
  fs.writeFileSync(LOCK_PATH, JSON.stringify(lock, null, 2) + '\n')
  copyAndVerify(dir, lock)
  console.log(`[sync-core] Updated core-lock.json to ${commit} (${Object.keys(files).length} files) and synced core/.`)
}

function runSync(explicitSource) {
  if (!fs.existsSync(LOCK_PATH)) fail('core-lock.json not found')
  const lock = JSON.parse(fs.readFileSync(LOCK_PATH, 'utf8'))
  if (!lock.commit || !/^[0-9a-f]{40}$/i.test(lock.commit)) {
    fail(`core-lock.json must pin a full 40-char commit SHA, got: ${lock.commit}`)
  }

  // Option 1: explicit --source or sibling ../Sabil checkout if it holds the exact pinned commit.
  const candidates = explicitSource
    ? [path.resolve(explicitSource)]
    : [path.resolve(ROOT, '..', 'Sabil'), path.resolve(ROOT, '..', 'sabil-app')]

  for (const candidate of candidates) {
    if (!fs.existsSync(path.join(candidate, '.git'))) {
      if (explicitSource) fail(`--source is not a git repo: ${candidate}`)
      continue
    }
    const head = git(candidate, ['rev-parse', 'HEAD'])
    if (head === lock.commit) {
      const dirty = git(candidate, ['status', '--porcelain'])
      if (dirty) {
        if (explicitSource) fail(`Local source ${candidate} has uncommitted changes; refusing to sync.`)
        continue
      }
      console.log(`[sync-core] Using local sabil-app at exact pinned commit ${lock.commit.slice(0, 12)} (${candidate})`)
      copyAndVerify(candidate, lock)
      console.log(`[sync-core] Synced & verified ${Object.keys(lock.files).length} files.`)
      return
    }
    if (explicitSource) {
      fail(`Commit mismatch in ${candidate}:\n  core-lock.json pins: ${lock.commit}\n  source HEAD is:      ${head}`)
    }
  }

  // Option 2: fetch exact pinned commit from remote repo into a temp directory.
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'sabil-core-'))
  try {
    console.log(`[sync-core] Fetching ${lock.repo} @ ${lock.commit.slice(0, 12)}...`)
    git(tmp, ['init', '-q'])
    git(tmp, ['remote', 'add', 'origin', lock.repo])
    git(tmp, ['fetch', '--depth', '1', 'origin', lock.commit])
    git(tmp, ['checkout', '--detach', 'FETCH_HEAD'])
    const fetched = git(tmp, ['rev-parse', 'HEAD'])
    if (fetched !== lock.commit) {
      fail(`Fetched commit mismatch: expected ${lock.commit}, got ${fetched}`)
    }
    copyAndVerify(tmp, lock)
    console.log(`[sync-core] Synced & verified ${Object.keys(lock.files).length} files from ${lock.repo}@${lock.commit.slice(0, 12)}.`)
  } catch (err) {
    fail(err instanceof Error ? err.message : String(err))
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true })
  }
}

const { mode, source } = parseArgs()
if (mode === 'check') runCheck()
else if (mode === 'update') runUpdate(source)
else runSync(source)
