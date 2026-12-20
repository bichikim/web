/** @vitest-environment node */
import {expect, it} from 'vitest'
import * as m from '@paraglide/message'

it('uses singular English album track copy when count is 1', () => {
  expect(m.album_track_count({count: 1}, {locale: 'en'})).toBe('1 track')
})

it('uses singular English vote copy when count is 1', () => {
  expect(m.feature_request_vote_count({count: 1}, {locale: 'en'})).toBe('1 vote')
})

it('uses singular English reminder history copy when count is 1', () => {
  expect(m.memory_memo_history({count: 1}, {locale: 'en'})).toBe('Reminded 1 time')
})
