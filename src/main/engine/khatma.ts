/**
 * A khatma: the whole mushaf, split between people, tracked on this machine.
 *
 * There is no server, so nobody's progress arrives by itself. A khatma is
 * created here, each part gets a page range and a code he can send, and a code
 * that comes back is recorded against that part. Nothing is assumed to be read
 * until it is marked.
 */
import fs from 'node:fs'
import path from 'node:path'
import zlib from 'node:zlib'
import { randomUUID } from 'node:crypto'

export interface KhatmaPart {
  id: string
  name: string
  fromPage: number
  toPage: number
  /** Pages marked as read for this part. */
  read: number[]
}

export interface Khatma {
  id: string
  name: string
  createdAt: number
  totalPages: number
  parts: KhatmaPart[]
}

export interface KhatmaFile {
  version: 1
  khatmas: Khatma[]
}

const CODE_PREFIX = 'سبيل-ختمة:'

function read(file: string): KhatmaFile {
  try {
    const parsed = JSON.parse(fs.readFileSync(file, 'utf8')) as KhatmaFile
    if (!parsed || !Array.isArray(parsed.khatmas)) return { version: 1, khatmas: [] }
    return { version: 1, khatmas: parsed.khatmas.filter((entry) => entry && typeof entry.id === 'string') }
  } catch {
    return { version: 1, khatmas: [] }
  }
}

function write(file: string, data: KhatmaFile): KhatmaFile {
  fs.mkdirSync(path.dirname(file), { recursive: true })
  const tmp = `${file}.tmp`
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2), 'utf8')
  fs.renameSync(tmp, file)
  return data
}

/** Split the pages evenly, and give the remainder to the first parts one by one. */
export function splitPages(totalPages: number, parts: number): Array<{ fromPage: number; toPage: number }> {
  const count = Math.max(1, Math.min(60, Math.round(parts)))
  const pages = Math.max(1, Math.round(totalPages))
  const base = Math.floor(pages / count)
  const remainder = pages % count
  const out: Array<{ fromPage: number; toPage: number }> = []
  let cursor = 1
  for (let index = 0; index < count; index += 1) {
    const size = base + (index < remainder ? 1 : 0)
    out.push({ fromPage: cursor, toPage: cursor + size - 1 })
    cursor += size
  }
  return out
}

export function listKhatmas(file: string): Khatma[] {
  return read(file).khatmas
}

export function createKhatma(
  file: string,
  name: string,
  parts: number,
  names: string[],
  totalPages = 604
): KhatmaFile {
  const data = read(file)
  const ranges = splitPages(totalPages, parts)
  const khatma: Khatma = {
    id: randomUUID(),
    name: name.trim() || 'ختمة',
    createdAt: Date.now(),
    totalPages,
    parts: ranges.map((range, index) => ({
      id: randomUUID(),
      name: (names[index] ?? '').trim() || `الجزء ${['الأول','الثاني','الثالث','الرابع','الخامس','السادس','السابع','الثامن','التاسع','العاشر'][index] ?? String(index + 1)}`,
      fromPage: range.fromPage,
      toPage: range.toPage,
      read: []
    }))
  }
  data.khatmas.unshift(khatma)
  return write(file, data)
}

export function deleteKhatma(file: string, id: string): KhatmaFile {
  const data = read(file)
  data.khatmas = data.khatmas.filter((entry) => entry.id !== id)
  return write(file, data)
}

/** Mark one page read, or unmark it; only pages inside the part's range count. */
export function setPageRead(
  file: string,
  khatmaId: string,
  partId: string,
  page: number,
  isRead: boolean
): KhatmaFile {
  const data = read(file)
  const part = data.khatmas.find((entry) => entry.id === khatmaId)?.parts.find((entry) => entry.id === partId)
  if (part && page >= part.fromPage && page <= part.toPage) {
    const has = part.read.includes(page)
    if (isRead && !has) part.read.push(page)
    if (!isRead && has) part.read = part.read.filter((entry) => entry !== page)
    part.read.sort((a, b) => a - b)
  }
  return write(file, data)
}

export interface PartProgress {
  read: number
  total: number
}

export function progressOf(part: KhatmaPart): PartProgress {
  return { read: part.read.length, total: part.toPage - part.fromPage + 1 }
}

/** A code carrying one part's range and the pages marked read so far. */
export function encodePart(khatma: Khatma, part: KhatmaPart): string {
  const payload = { k: khatma.name, n: part.name, f: part.fromPage, t: part.toPage, r: part.read }
  const packed = zlib.deflateRawSync(Buffer.from(JSON.stringify(payload), 'utf8'), { level: 9 })
  return `${CODE_PREFIX}${packed.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')}`
}

export interface PartCode {
  khatma: string
  name: string
  fromPage: number
  toPage: number
  read: number[]
}

export function decodePart(code: string): PartCode | null {
  const raw = code.trim().replace(/^سبيل-ختمة\s*:\s*/, '').trim()
  if (!raw) return null
  try {
    const buffer = Buffer.from(raw.replace(/-/g, '+').replace(/_/g, '/'), 'base64')
    const payload = JSON.parse(zlib.inflateRawSync(buffer).toString('utf8')) as {
      k?: string
      n?: string
      f?: number
      t?: number
      r?: number[]
    }
    const fromPage = Math.round(Number(payload.f))
    const toPage = Math.round(Number(payload.t))
    if (!Number.isFinite(fromPage) || !Number.isFinite(toPage) || toPage < fromPage) return null
    return {
      khatma: String(payload.k ?? ''),
      name: String(payload.n ?? ''),
      fromPage,
      toPage,
      read: Array.isArray(payload.r)
        ? payload.r.map((value) => Math.round(Number(value))).filter((page) => page >= fromPage && page <= toPage)
        : []
    }
  } catch {
    return null
  }
}

/** Record a part's reported progress onto the matching part of a khatma. */
export function applyPartProgress(file: string, khatmaId: string, code: PartCode): KhatmaFile {
  const data = read(file)
  const khatma = data.khatmas.find((entry) => entry.id === khatmaId)
  if (khatma) {
    const part = khatma.parts.find((entry) => entry.fromPage === code.fromPage && entry.toPage === code.toPage)
    if (part) part.read = [...new Set([...part.read, ...code.read])].sort((a, b) => a - b)
  }
  return write(file, data)
}
