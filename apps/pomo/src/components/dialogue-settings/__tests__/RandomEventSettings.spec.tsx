import {createDeferred} from 'src/__tests__/create-deferred'
/** @vitest-environment jsdom */

import {createRandomEventPreferenceOptions} from 'src/features/focus-room-dialogue'
import {getRandomEventDelay} from 'src/features/focus-room-dialogue/use-random-event'
import {createEffect} from 'solid-js'
import {PreferenceProvider, usePreference} from 'src/hooks/use-preference'
import {fireEvent, render, screen} from '@solidjs/testing-library'
import userEvent from '@testing-library/user-event'
import {afterEach, beforeEach, expect, it, vi} from 'vitest'

import {
  DEFAULT_RANDOM_EVENT_SETTINGS,
  type RandomEventSettings as RandomEventSettingsValue,
} from 'src/features/focus-room-dialogue/random-event-settings'
import {webLocalStorage} from 'src/hooks/use-preference/web-local-storage'
import {RandomEventSettings} from '../RandomEventSettings'

const settingsMocks = vi.hoisted(() => ({
  read: vi.fn<() => Promise<RandomEventSettingsValue>>(),
  write: vi.fn<(settings: unknown) => Promise<void>>(),
}))

vi.mock('src/features/focus-room-dialogue', async () => {
  const actual: typeof import('src/features/focus-room-dialogue/random-event-settings') =
    await vi.importActual('src/features/focus-room-dialogue/random-event-settings')

  return {
    ...actual,
    createRandomEventPreferenceOptions: (options = {}) => ({
      ...actual.createRandomEventPreferenceOptions(options),
      storage: {
        read: () => settingsMocks.read(),
        subscribe: webLocalStorage.subscribe,
        write: (_key: string, value: unknown) => settingsMocks.write(value),
      },
    }),
  }
})

beforeEach(() => {
  settingsMocks.read.mockResolvedValue(DEFAULT_RANDOM_EVENT_SETTINGS)
  settingsMocks.write.mockResolvedValue(undefined)
  vi.stubGlobal('reportError', vi.fn())
  vi.useFakeTimers()
})

afterEach(() => {
  vi.clearAllMocks()
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

it('should save a valid interval after changes remain idle for 500 milliseconds', async () => {
  render(() => <RandomEventSettings />, {wrapper: PreferenceProvider})
  await vi.advanceTimersByTimeAsync(0)

  expect(screen.queryByRole('button', {name: '간격 저장'})).toBeNull()
  expect(screen.queryByRole('switch', {name: '랜덤 이벤트 사용'})).toBeNull()

  fireEvent.input(screen.getByRole('spinbutton', {name: '랜덤 이벤트 최소 간격(분)'}), {
    target: {value: '12'},
  })
  fireEvent.input(screen.getByRole('spinbutton', {name: '랜덤 이벤트 최대 간격(분)'}), {
    target: {value: '24'},
  })

  await vi.advanceTimersByTimeAsync(499)
  expect(settingsMocks.write).not.toHaveBeenCalled()

  await vi.advanceTimersByTimeAsync(1)
  expect(settingsMocks.write).toHaveBeenCalledOnce()
  expect(settingsMocks.write).toHaveBeenCalledWith({
    ...DEFAULT_RANDOM_EVENT_SETTINGS,
    maximumMinutes: 24,
    minimumMinutes: 12,
  })
})

it('should save fullwidth interval values pasted into both fields', async () => {
  const user = userEvent.setup({advanceTimers: vi.advanceTimersByTime})
  render(() => <RandomEventSettings />, {wrapper: PreferenceProvider})
  await vi.advanceTimersByTimeAsync(0)

  const minimumInput = screen.getByRole('spinbutton', {name: '랜덤 이벤트 최소 간격(분)'})
  const maximumInput = screen.getByRole('spinbutton', {name: '랜덤 이벤트 최대 간격(분)'})
  await user.clear(minimumInput)
  await user.paste('１２')
  await user.clear(maximumInput)
  await user.paste('２４')

  await vi.advanceTimersByTimeAsync(499)
  expect(settingsMocks.write).not.toHaveBeenCalled()

  await vi.advanceTimersByTimeAsync(1)
  expect(settingsMocks.write).toHaveBeenCalledOnce()
  expect(settingsMocks.write).toHaveBeenCalledWith({
    ...DEFAULT_RANDOM_EVENT_SETTINGS,
    maximumMinutes: 24,
    minimumMinutes: 12,
  })
})

it('should support arrow controls for the minimum interval', async () => {
  render(() => <RandomEventSettings />, {wrapper: PreferenceProvider})
  await vi.advanceTimersByTimeAsync(0)

  const minimumInput = screen.getByRole('spinbutton', {name: '랜덤 이벤트 최소 간격(분)'})
  expect(minimumInput).toHaveClass('h-auto', 'py-2')

  fireEvent.click(screen.getByRole('button', {name: '랜덤 이벤트 최소 간격 줄이기'}))
  await vi.advanceTimersByTimeAsync(500)

  expect(settingsMocks.write).toHaveBeenCalledWith({
    ...DEFAULT_RANDOM_EVENT_SETTINGS,
    minimumMinutes: DEFAULT_RANDOM_EVENT_SETTINGS.minimumMinutes - 1,
  })
})

it('should cancel a pending save when the interval becomes invalid', async () => {
  render(() => <RandomEventSettings />, {wrapper: PreferenceProvider})
  await vi.advanceTimersByTimeAsync(0)

  fireEvent.input(screen.getByRole('spinbutton', {name: '랜덤 이벤트 최소 간격(분)'}), {
    target: {value: '15'},
  })
  fireEvent.input(screen.getByRole('spinbutton', {name: '랜덤 이벤트 최대 간격(분)'}), {
    target: {value: '10'},
  })
  await vi.advanceTimersByTimeAsync(500)

  expect(settingsMocks.write).not.toHaveBeenCalled()
  expect(
    screen
      .getByRole('spinbutton', {name: '랜덤 이벤트 최소 간격(분)'})
      .getAttribute('aria-invalid'),
  ).toBe('true')
  expect(screen.getByRole('status').textContent).toContain('최소 간격은 최대 간격보다')
})

it('should flush a pending valid interval when the settings unmount', async () => {
  const result = render(() => <RandomEventSettings />, {wrapper: PreferenceProvider})
  await vi.advanceTimersByTimeAsync(0)
  fireEvent.input(screen.getByRole('spinbutton', {name: '랜덤 이벤트 최소 간격(분)'}), {
    target: {value: '12'},
  })

  result.unmount()
  await vi.advanceTimersByTimeAsync(500)

  expect(settingsMocks.write).toHaveBeenCalledWith({
    ...DEFAULT_RANDOM_EVENT_SETTINGS,
    minimumMinutes: 12,
  })
})

it('should restore the persisted interval after an automatic save failure', async () => {
  const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined)
  settingsMocks.write.mockRejectedValue(new Error('Storage unavailable'))
  render(() => <RandomEventSettings />, {wrapper: PreferenceProvider})
  await vi.advanceTimersByTimeAsync(0)

  const minimumInput = screen.getByRole('spinbutton', {name: '랜덤 이벤트 최소 간격(분)'})
  fireEvent.input(minimumInput, {
    target: {value: '12'},
  })
  await vi.advanceTimersByTimeAsync(500)

  expect(screen.getByRole('status').textContent).toBe('랜덤 이벤트 설정을 저장하지 못했어요.')
  expect(minimumInput).toHaveValue(String(DEFAULT_RANDOM_EVENT_SETTINGS.minimumMinutes))
  expect(consoleError).toHaveBeenCalledOnce()
})

it('should restore the interval used for the next focus-room event when saving fails', async () => {
  const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined)
  settingsMocks.write.mockRejectedValueOnce(new Error('Storage unavailable'))
  const recordDelay = vi.fn()
  const SchedulerProbe = () => {
    const [settings] = usePreference(createRandomEventPreferenceOptions())
    createEffect(() => {
      const current = settings()
      if (current !== null) {
        recordDelay(getRandomEventDelay(current, () => 0))
      }
    })
    return null
  }
  render(
    () => (
      <>
        <RandomEventSettings />
        <SchedulerProbe />
      </>
    ),
    {wrapper: PreferenceProvider},
  )
  try {
    await vi.advanceTimersByTimeAsync(0)
    const minimum = screen.getByRole('spinbutton', {name: '랜덤 이벤트 최소 간격(분)'})
    fireEvent.input(minimum, {target: {value: '15'}})
    await vi.advanceTimersByTimeAsync(500)

    expect(screen.getByRole('status')).toHaveTextContent('랜덤 이벤트 설정을 저장하지 못했어요.')
    expect(minimum).toHaveValue(String(DEFAULT_RANDOM_EVENT_SETTINGS.minimumMinutes))
    expect(recordDelay).toHaveBeenLastCalledWith(
      DEFAULT_RANDOM_EVENT_SETTINGS.minimumMinutes * 60_000,
    )
  } finally {
    consoleError.mockRestore()
  }
})

it('should report a load failure after a successful edit when settings reload', async () => {
  const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined)
  render(() => <RandomEventSettings />, {wrapper: PreferenceProvider})
  await vi.advanceTimersByTimeAsync(0)

  const minimumInput = screen.getByRole('spinbutton', {name: '랜덤 이벤트 최소 간격(분)'})
  fireEvent.input(minimumInput, {target: {value: '12'}})
  await vi.advanceTimersByTimeAsync(500)

  expect(settingsMocks.write).toHaveBeenCalledOnce()
  expect(minimumInput).toHaveValue('12')

  const reloadFailure = new Error('Storage unavailable on reload')
  settingsMocks.read.mockRejectedValueOnce(reloadFailure)
  globalThis.dispatchEvent(
    new StorageEvent('storage', {
      key: 'pomo:random-event-settings:v1',
      storageArea: globalThis.localStorage,
    }),
  )
  await vi.advanceTimersByTimeAsync(0)

  expect(screen.getByRole('status')).toHaveTextContent('랜덤 이벤트 설정을 불러오지 못했어요.')
  expect(minimumInput).toHaveValue('12')
  expect(consoleError).toHaveBeenCalledWith('Failed to load random event settings.', reloadFailure)
})

it('should keep a save failure classification while a later edit is pending', async () => {
  const firstWrite = createDeferred<void>()
  const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined)
  settingsMocks.write.mockReturnValueOnce(firstWrite.promise)
  render(() => <RandomEventSettings />, {wrapper: PreferenceProvider})
  await vi.advanceTimersByTimeAsync(0)

  const minimumInput = screen.getByRole('spinbutton', {name: '랜덤 이벤트 최소 간격(분)'})
  fireEvent.input(minimumInput, {target: {value: '12'}})
  await vi.advanceTimersByTimeAsync(500)
  fireEvent.input(minimumInput, {target: {value: '13'}})
  firstWrite.resolve()
  await vi.advanceTimersByTimeAsync(0)

  const reloadFailure = new Error('Storage unavailable on reload')
  settingsMocks.read.mockRejectedValueOnce(reloadFailure)
  globalThis.dispatchEvent(
    new StorageEvent('storage', {
      key: 'pomo:random-event-settings:v1',
      storageArea: globalThis.localStorage,
    }),
  )
  await vi.advanceTimersByTimeAsync(0)

  expect(screen.getByRole('status')).toHaveTextContent('랜덤 이벤트 설정을 저장하지 못했어요.')
  expect(minimumInput).toHaveValue('13')
  expect(consoleError).toHaveBeenCalledWith('Failed to save random event settings.', reloadFailure)
  await vi.advanceTimersByTimeAsync(500)
  expect(settingsMocks.write).toHaveBeenLastCalledWith({
    ...DEFAULT_RANDOM_EVENT_SETTINGS,
    minimumMinutes: 13,
  })
})

it.each(['13', 'invalid'])(
  'should preserve a newer draft %s after an earlier save fails',
  async (draft) => {
    const firstWrite = createDeferred<void>()
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
    settingsMocks.write.mockReturnValueOnce(firstWrite.promise)
    render(() => <RandomEventSettings />, {wrapper: PreferenceProvider})
    await vi.advanceTimersByTimeAsync(0)

    const minimumInput = screen.getByRole('spinbutton', {name: '랜덤 이벤트 최소 간격(분)'})
    fireEvent.input(minimumInput, {target: {value: '12'}})
    await vi.advanceTimersByTimeAsync(500)
    fireEvent.input(minimumInput, {target: {value: draft}})
    firstWrite.reject(new Error('Earlier save failed'))
    await vi.advanceTimersByTimeAsync(0)

    expect(minimumInput).toHaveValue(draft)
    await vi.advanceTimersByTimeAsync(500)
    if (draft === '13') {
      expect(settingsMocks.write).toHaveBeenLastCalledWith({
        ...DEFAULT_RANDOM_EVENT_SETTINGS,
        minimumMinutes: 13,
      })
    } else {
      expect(settingsMocks.write).toHaveBeenCalledOnce()
      expect(minimumInput).toHaveAttribute('aria-invalid', 'true')
    }
  },
)

it('should report a failure for a later write queued behind an earlier save', async () => {
  const firstWrite = createDeferred<void>()
  const secondWrite = createDeferred<void>()
  const saveFailure = new Error('Storage unavailable on the later save')
  const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined)
  settingsMocks.write
    .mockReturnValueOnce(firstWrite.promise)
    .mockReturnValueOnce(secondWrite.promise)
  render(() => <RandomEventSettings />, {wrapper: PreferenceProvider})
  await vi.advanceTimersByTimeAsync(0)

  const minimumInput = screen.getByRole('spinbutton', {name: '랜덤 이벤트 최소 간격(분)'})
  fireEvent.input(minimumInput, {target: {value: '12'}})
  await vi.advanceTimersByTimeAsync(500)
  fireEvent.input(minimumInput, {target: {value: '13'}})
  await vi.advanceTimersByTimeAsync(500)

  expect(settingsMocks.write).toHaveBeenCalledOnce()
  firstWrite.resolve()
  await vi.advanceTimersByTimeAsync(0)

  expect(settingsMocks.write).toHaveBeenCalledTimes(2)
  secondWrite.reject(saveFailure)
  await vi.advanceTimersByTimeAsync(0)

  expect(screen.getByRole('status')).toHaveTextContent('랜덤 이벤트 설정을 저장하지 못했어요.')
  expect(minimumInput).toHaveValue('12')
  expect(consoleError).toHaveBeenCalledWith('Failed to save random event settings.', saveFailure)
})

it('should report a loading failure after enabling interval inputs', async () => {
  const failure = new Error('Storage unavailable')
  const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined)
  settingsMocks.read.mockRejectedValue(failure)

  render(() => <RandomEventSettings />, {wrapper: PreferenceProvider})
  await vi.advanceTimersByTimeAsync(0)

  expect(screen.getByRole('status')).toHaveTextContent('랜덤 이벤트 설정을 불러오지 못했어요.')
  expect(screen.getByRole('spinbutton', {name: '랜덤 이벤트 최소 간격(분)'})).toBeEnabled()
  expect(consoleError).toHaveBeenCalledWith('Failed to load random event settings.', failure)
})

it('should ignore a late settings load after disposal', async () => {
  const deferred = createDeferred<RandomEventSettingsValue>()
  settingsMocks.read.mockReturnValue(deferred.promise)
  const result = render(() => <RandomEventSettings />, {wrapper: PreferenceProvider})

  result.unmount()
  deferred.resolve({...DEFAULT_RANDOM_EVENT_SETTINGS, minimumMinutes: 12})
  await vi.advanceTimersByTimeAsync(0)

  expect(settingsMocks.write).not.toHaveBeenCalled()
})

it('should ignore a late settings load failure after disposal', async () => {
  const deferred = createDeferred<RandomEventSettingsValue>()
  const failure = new Error('Storage unavailable')
  const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined)
  settingsMocks.read.mockReturnValue(deferred.promise)
  const result = render(() => <RandomEventSettings />, {wrapper: PreferenceProvider})

  result.unmount()
  deferred.reject(failure)
  await vi.advanceTimersByTimeAsync(0)

  expect(consoleError).not.toHaveBeenCalled()
})

it('should avoid showing a save error after disposal during an in-flight save', async () => {
  const deferred = createDeferred<void>()
  const failure = new Error('Storage unavailable')
  const consoleError = vi.spyOn(console, 'error').mockImplementation(() => undefined)
  settingsMocks.write.mockReturnValue(deferred.promise)
  const result = render(() => <RandomEventSettings />, {wrapper: PreferenceProvider})
  await vi.advanceTimersByTimeAsync(0)

  fireEvent.input(screen.getByRole('spinbutton', {name: '랜덤 이벤트 최소 간격(분)'}), {
    target: {value: '12'},
  })
  await vi.advanceTimersByTimeAsync(500)
  result.unmount()
  deferred.reject(failure)
  await vi.advanceTimersByTimeAsync(0)

  expect(consoleError).not.toHaveBeenCalled()
})

it('should announce saving success only after persistence confirms the interval', async () => {
  const write = createDeferred<void>()
  settingsMocks.write.mockReturnValueOnce(write.promise)
  render(() => <RandomEventSettings />, {wrapper: PreferenceProvider})
  await vi.advanceTimersByTimeAsync(0)

  const minimum = screen.getByRole('spinbutton', {name: '랜덤 이벤트 최소 간격(분)'})
  fireEvent.input(minimum, {target: {value: '12'}})
  await vi.advanceTimersByTimeAsync(500)

  expect(settingsMocks.write).toHaveBeenCalledOnce()
  expect(screen.queryByText('랜덤 이벤트 설정을 저장했어요.')).not.toBeInTheDocument()

  write.resolve()
  await vi.advanceTimersByTimeAsync(0)
  expect(screen.getByRole('status')).toHaveTextContent('랜덤 이벤트 설정을 저장했어요.')
})

it.each(['1e2', '0x10'])('should reject the nondecimal interval %s', async (literal) => {
  render(() => <RandomEventSettings />, {wrapper: PreferenceProvider})
  await vi.advanceTimersByTimeAsync(0)

  const input = screen.getByRole('spinbutton', {name: '랜덤 이벤트 최대 간격(분)'})
  fireEvent.input(input, {target: {value: literal}})
  expect(input).toHaveAttribute('aria-invalid', 'true')
  expect(input).not.toHaveAttribute('aria-valuenow')
  await vi.advanceTimersByTimeAsync(500)
  expect(settingsMocks.write).not.toHaveBeenCalled()
})
