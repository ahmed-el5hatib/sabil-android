/**
 * Formatting that people read: sizes, durations, and what a failed tool says.
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { humanBytes, humanDuration, humanSpeed } from '../src/renderer/src/lib/format.ts'

test('durations are minutes and hours, not raw seconds', () => {
  assert.equal(humanDuration(37), '0:37')
  assert.equal(humanDuration(757), '12:37')
  assert.equal(humanDuration(4549), '1:15:49')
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
