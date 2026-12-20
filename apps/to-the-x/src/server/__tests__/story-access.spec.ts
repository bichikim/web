/** @vitest-environment node */
import {mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {afterEach, beforeEach, expect, it, vi} from 'vitest'
import {createStoryAccess} from '../story-access'

const first = '12345678-1234-1234-1234-123456789abc'
const second = '12345678-5678-1234-1234-123456789abc'
const environment = {
  TO_THE_X_PAID_JOURNEYS: `${first},${second}`,
  TO_THE_X_PAID_STORY_DAILY_LIMIT: '4',
}
let directory: string
beforeEach(() => {
  vi.useFakeTimers({toFake: ['Date']})
  vi.setSystemTime(new Date('2026-11-01T23:59:59.000Z'))
  directory = mkdtempSync(join(tmpdir(), 'to-the-x-paid-budget-'))
})
afterEach(() => {
  vi.useRealTimers()
  rmSync(directory, {force: true, recursive: true})
})

const reserve = (access: ReturnType<typeof createStoryAccess>, token: string) => {
  const authorization = access.paidGeneration(token)
  if (authorization.kind !== 'authorized') {
    throw new Error(`Expected paid generation to be authorized, got ${authorization.kind}`)
  }
  return authorization.reserve()
}

it('should persist each approved journey’s share of the paid budget', () => {
  const access = createStoryAccess(environment, directory)
  expect(reserve(access, first)).toBe(true)
  expect(reserve(access, first)).toBe(true)

  const restarted = createStoryAccess(environment, directory)
  expect(reserve(restarted, first)).toBe(false)
  expect(reserve(restarted, second)).toBe(true)
  expect(reserve(restarted, second)).toBe(true)
  expect(reserve(restarted, second)).toBe(false)
})

it('should count existing daily usage toward the same overall spending limit', () => {
  const day = new Date().toISOString().slice(0, 10)
  writeFileSync(join(directory, 'paid-story-budget.json'), JSON.stringify({count: 3, day}))
  const access = createStoryAccess(environment, directory)

  expect(reserve(access, first)).toBe(true)
  expect(reserve(access, second)).toBe(false)
})

it.each(['{truncated', '{"count":-1,"day":"2026-11-01"}', '{"count":1,"day":"invalid"}'])(
  'should deny generation and preserve an invalid budget record (%s)',
  (record) => {
    using log = vi.spyOn(console, 'error').mockImplementation(() => undefined)
    const path = join(directory, 'paid-story-budget.json')
    writeFileSync(path, record)

    expect(reserve(createStoryAccess(environment, directory), first)).toBe(false)
    expect(readFileSync(path, 'utf8')).toBe(record)
    expect(log).toHaveBeenCalledOnce()
  },
)

it('should reset both paid limits at UTC midnight', () => {
  const day = new Date().toISOString().slice(0, 10)
  writeFileSync(join(directory, 'paid-story-budget.json'), JSON.stringify({count: 4, day}))
  const access = createStoryAccess(environment, directory)
  expect(reserve(access, first)).toBe(false)

  vi.setSystemTime(new Date('2026-11-02T00:00:00.000Z'))

  expect(reserve(access, first)).toBe(true)
  expect(reserve(access, second)).toBe(true)
})
