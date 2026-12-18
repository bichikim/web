/** @vitest-environment jsdom */
import {cleanup, renderHook} from '@solidjs/testing-library'
import {afterEach, expect, test, vi} from 'vitest'
import {useCompanionTheme} from '..'

afterEach(() => {
  cleanup()
  localStorage.removeItem('poffo-companion:theme')
  delete document.documentElement.dataset.companionTheme
  vi.unstubAllGlobals()
})

test('should use the light palette even when the system prefers dark', () => {
  vi.stubGlobal('matchMedia', () => ({matches: true}))
  const {result} = renderHook(useCompanionTheme)
  expect(result.value()).toBe('light')
  expect(document.documentElement.dataset.companionTheme).toBe('light')
})

test('should restore the theme last chosen in the app', () => {
  const {result, cleanup: dispose} = renderHook(useCompanionTheme)
  result.select('dark')
  expect(document.documentElement.dataset.companionTheme).toBe('dark')
  dispose()
  const {result: reopened} = renderHook(useCompanionTheme)
  expect(reopened.value()).toBe('dark')
})
