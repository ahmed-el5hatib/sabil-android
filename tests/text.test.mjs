/**
 * The small text helpers, which decide what a person actually reads on screen.
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { bi, splitBi, stripIpcPrefix, arForStored } from '../src/shared/i18n-error.ts'

test('a two-language message splits into its halves', () => {
  const message = bi('الملف اتقفل', 'the file was closed')
  assert.deepEqual(splitBi(message), { ar: 'الملف اتقفل', en: 'the file was closed' })
  assert.equal(splitBi('عربي بس'), null)
})

test('the IPC wrapper never reaches the person', () => {
  const wrapped = "Error invoking remote method 'sabil:stream': Error: " + bi('مش قادرين', 'failed')
  assert.equal(stripIpcPrefix(wrapped).startsWith('مش قادرين'), true)
})

test('a stored English sentence is translated, an unknown one is left alone', () => {
  assert.equal(arForStored('The downloaded file disappeared'), 'الملف اللي نزّلناه اختفى')
  assert.equal(arForStored('something nobody wrote a sentence for'), null)
})
