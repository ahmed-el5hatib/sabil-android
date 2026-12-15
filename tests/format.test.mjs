/**
 * Formatting that people read: sizes, durations, and what a failed tool says.
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { humanBytes, humanDuration, humanSpeed } from '../src/renderer/src/lib/format.ts'

test('durations are minutes and hours, in Arabic digits like the rest of the app', () => {
  assert.equal(humanDuration(37), '٠:٣٧')
  assert.equal(humanDuration(757), '١٢:٣٧')
  assert.equal(humanDuration(4549), '١:١٥:٤٩')
  assert.equal(humanDuration(null), '')
  assert.equal(humanDuration(0), '')
})

test('sizes are Arabic words with Western digits', () => {
  assert.equal(humanBytes(512), '512 بايت')
  assert.equal(humanBytes(1024 * 1024 * 3), '3.0 ميجا')
  assert.equal(humanBytes(null), '')
})

test('speed reads as a rate', () => {
  assert.equal(humanSpeed(2048).endsWith('/ث'), true)
  assert.equal(humanSpeed(0), '')
})
