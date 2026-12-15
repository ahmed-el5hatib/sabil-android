import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import zlib from 'node:zlib'
import test from 'node:test'
import {
  addToPlaylist,
  createPlaylist,
  deletePlaylist,
  encodePlaylist,
  importPlaylist,
  listPlaylists,
  moveInPlaylist,
  removeFromPlaylist
} from '../src/main/engine/playlists.ts'

const file = () => path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'sabil-pl-')), 'playlists.json')

const item = (n) => ({ videoId: `vid${n}`, title: `درس ${n}`, channel: 'الشعراوي', durationSeconds: 600 + n })

test('a playlist keeps its order and survives a reload', () => {
  const f = file()
  createPlaylist(f, 'قصص القرآن')
  const id = listPlaylists(f)[0].id
  addToPlaylist(f, id, item(1))
  addToPlaylist(f, id, item(2))
  addToPlaylist(f, id, item(3))
  const again = listPlaylists(f)[0]
  assert.deepEqual(again.items.map((entry) => entry.videoId), ['vid1', 'vid2', 'vid3'])
  moveInPlaylist(f, id, 'vid3', -1)
  assert.deepEqual(listPlaylists(f)[0].items.map((entry) => entry.videoId), ['vid1', 'vid3', 'vid2'])
  removeFromPlaylist(f, id, 'vid1')
  assert.deepEqual(listPlaylists(f)[0].items.map((entry) => entry.videoId), ['vid3', 'vid2'])
  deletePlaylist(f, id)
  assert.equal(listPlaylists(f).length, 0)
})

test('the same lesson is not added twice', () => {
  const f = file()
  createPlaylist(f, 'ق')
  const id = listPlaylists(f)[0].id
  addToPlaylist(f, id, item(1))
  addToPlaylist(f, id, item(1))
  assert.equal(listPlaylists(f)[0].items.length, 1)
})

test('a code round-trips into a copy that can be edited', () => {
  const f = file()
  createPlaylist(f, 'أ')
  const id = listPlaylists(f)[0].id
  addToPlaylist(f, id, item(1))
  addToPlaylist(f, id, item(2))
  const code = encodePlaylist(listPlaylists(f)[0])
  assert.ok(code.startsWith('سبيل:'))
  assert.ok(code.length < 400, `code too long: ${code.length}`)

  const target = file()
  const result = importPlaylist(target, code)
  assert.equal(result.imported, 2)
  assert.equal(result.skipped, 0)
  const copy = listPlaylists(target)[0]
  assert.equal(copy.name, 'أ')
  assert.deepEqual(copy.items.map((entry) => entry.videoId), ['vid1', 'vid2'])

  // editing the copy must not touch the original
  removeFromPlaylist(target, copy.id, 'vid1')
  assert.equal(listPlaylists(f)[0].items.length, 2)
  assert.equal(listPlaylists(target)[0].items.length, 1)
})

test('a broken code says so, and a partly bad one counts what it skipped', () => {
  const f = file()
  assert.equal(importPlaylist(f, 'سبيل:not-a-real-code').error !== null, true)
  assert.equal(importPlaylist(f, '').error !== null, true)

  const good = { n: 'م', items: [{ v: 'a1', t: 'x', c: 'c', d: 1 }, { t: 'no id' }] }
  const packed = zlib.deflateRawSync(Buffer.from(JSON.stringify(good))).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
  const result = importPlaylist(f, `سبيل:${packed}`)
  assert.equal(result.imported, 1)
  assert.equal(result.skipped, 1)
})
