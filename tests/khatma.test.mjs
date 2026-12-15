import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import test from 'node:test'
import {
  applyPartProgress,
  createKhatma,
  decodePart,
  encodePart,
  listKhatmas,
  setPageRead,
  splitPages
} from '../src/main/engine/khatma.ts'

const file = () => path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'sabil-kh-')), 'khatma.json')

test('604 pages split evenly, remainder to the first parts, no page lost or doubled', () => {
  const ranges = splitPages(604, 5)
  assert.equal(ranges.length, 5)
  assert.equal(ranges[0].fromPage, 1)
  assert.equal(ranges.at(-1).toPage, 604)
  let seen = 0
  for (const range of ranges) seen += range.toPage - range.fromPage + 1
  assert.equal(seen, 604)
  for (let i = 1; i < ranges.length; i += 1) assert.equal(ranges[i].fromPage, ranges[i - 1].toPage + 1)
})

test('marking pages respects the range and survives a reload', () => {
  const f = file()
  createKhatma(f, 'ختمة رمضان', 2, ['أنا', 'أخي'])
  const khatma = listKhatmas(f)[0]
  const part = khatma.parts[0]
  setPageRead(f, khatma.id, part.id, part.fromPage, true)
  setPageRead(f, khatma.id, part.id, part.fromPage, true) // twice is still once
  setPageRead(f, khatma.id, part.id, 604, true) // outside this part's range
  const reloaded = listKhatmas(f)[0].parts[0]
  assert.deepEqual(reloaded.read, [part.fromPage])
  setPageRead(f, khatma.id, part.id, part.fromPage, false)
  assert.deepEqual(listKhatmas(f)[0].parts[0].read, [])
})

test('a part code round-trips and records progress onto the matching part', () => {
  const f = file()
  createKhatma(f, 'ختمة', 3, ['أ', 'ب', 'ج'])
  const khatma = listKhatmas(f)[0]
  const part = khatma.parts[1]
  const other = { ...part, read: [part.fromPage, part.fromPage + 1] }
  const code = encodePart(khatma, other)
  assert.ok(code.startsWith('سبيل-ختمة:'))
  const decoded = decodePart(code)
  assert.equal(decoded.fromPage, part.fromPage)
  assert.deepEqual(decoded.read, [part.fromPage, part.fromPage + 1])
  applyPartProgress(f, khatma.id, decoded)
  assert.deepEqual(listKhatmas(f)[0].parts[1].read, [part.fromPage, part.fromPage + 1])
  assert.equal(decodePart('سبيل-ختمة:nonsense'), null)
})
