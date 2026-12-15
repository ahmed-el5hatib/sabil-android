import assert from 'node:assert/strict'
import test from 'node:test'
import { count, countWords } from '../src/renderer/src/lib/format.ts'

test('a count that would show a five is spelled out, everything else keeps digits', () => {
  assert.equal(count(3), '٣')
  assert.equal(count(7), '٧')
  assert.equal(count(5), 'خمسة')
  assert.equal(count(15), 'خمسة عشر')
  assert.equal(count(25), 'خمسة وعشرون')
  assert.equal(count(45), 'خمسة وأربعون')
  assert.equal(count(50), 'خمسون')
  assert.equal(count(51), 'واحد وخمسون')
  assert.equal(count(301), '٣٠١')
  assert.equal(count(105), 'مئة وخمسة')
  // agreement: نسخة and صفحة are feminine
  assert.equal(count(5, true), 'خمسة')
  assert.equal(countWords(301, true), 'ثلاثمئة وواحدة')
  assert.equal(countWords(301), 'ثلاثمئة وواحد')
  assert.equal(countWords(1, true), 'واحدة')
  assert.equal(countWords(2, true), 'اثنتان')
})
