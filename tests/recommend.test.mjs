import assert from 'node:assert/strict'
import test from 'node:test'
import { suggest } from '../src/renderer/src/lib/recommend.ts'

const lesson = (id, channel) => ({ videoId: id, title: `درس ${id}`, channel, durationSeconds: 600 })
const candidates = [
  lesson('a', 'الشعراوي'),
  lesson('b', 'الشعراوي'),
  lesson('c', 'النابلسي'),
  lesson('d', 'مصطفى حسني')
]

test('a fresh install still gets suggestions, with an honest reason', () => {
  const out = suggest(candidates, { interests: [], preferredChannels: [], channelTopics: {}, progress: {}, saved: [] })
  assert.equal(out.length, 3)
  assert.equal(out[0].reason, 'بداية مقترحة')
})

test('a chosen topic lifts its channel and says so', () => {
  const out = suggest(candidates, {
    interests: ['تفسير'],
    preferredChannels: [],
    channelTopics: { النابلسي: 'تفسير' },
    progress: {},
    saved: []
  })
  assert.equal(out[0].lesson.channel, 'النابلسي')
  assert.equal(out[0].reason, 'لأنك اخترت تفسير')
})

test('a started lesson comes before an unstarted one, and a finished one drops', () => {
  const out = suggest(candidates, {
    interests: [],
    preferredChannels: ['الشعراوي'],
    channelTopics: {},
    progress: { a: { seconds: 300, total: 600 }, b: { seconds: 600, total: 600 } },
    saved: []
  })
  const ids = out.map((entry) => entry.lesson.videoId)
  assert.ok(ids.includes('a'))
  assert.ok(!ids.includes('b'), 'a finished lesson should not be suggested')
  assert.equal(out[0].lesson.videoId, 'a')
  assert.equal(out[0].reason, 'كمّلت جزء منه ولسه فاضل')
})

test('one suggestion per channel', () => {
  const out = suggest(candidates, { interests: [], preferredChannels: ['الشعراوي'], channelTopics: {}, progress: {}, saved: [] })
  const channels = out.map((entry) => entry.lesson.channel)
  assert.equal(new Set(channels).size, channels.length)
})
