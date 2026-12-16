import {expect, test} from 'vitest'
import {createReplyTiming} from '../reply-timing'

test('maps the audio clock into consecutive sentences and hides uncertain alignment', () => {
  const positions = createReplyTiming()
  const text = '안녕! 그다음 이야기를 들어봐요.'
  positions.align({
    offset: 2,
    segment: 0,
    sequence: 1,
    source: '[반가운 목소리] 안녕! 그다음 이야기를 들어봐요.',
    words: [
      {end: 0.3, start: 0, text: '안녕!'},
      {end: 0.9, start: 0.45, text: '그다음'},
    ],
  })
  expect(positions.position(1, 2.1, text)).toBe(0)
  expect(positions.position(1, 2.4, text)).toBeNull()
  expect(positions.position(1, 2.5, text)).toBe(text.indexOf('그다음'))
  expect(positions.position(1, 2.5, `${text} ${text}`)).toBeNull()
  expect(positions.position(2, 2.5, text)).toBeNull()
})
