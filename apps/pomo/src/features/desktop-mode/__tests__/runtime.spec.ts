import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest'

import {
  closeControlSurface,
  navigateBackgroundSurface,
  openControlSurface,
  restoreBackgroundContent,
  restoreSurface,
  setBackgroundSurface,
  setWidgetSurface,
} from '@winter-love/desktop-surface'
import {getBackgroundRepository} from 'src/features/background'
import {
  DEFAULT_P_DISPLAY_PREFERENCES,
  writePDisplayPreferences,
} from '../../focus-room-display-preferences'
import {
  applyDesktopMode,
  createDesktopContentSurfaceSynchronizer,
  finishDesktopModeTransition,
  prepareDesktopModeTransition,
  shouldHandoffDesktopModeOwner,
  synchronizeDesktopBackground,
} from '../runtime'

vi.mock('@winter-love/desktop-surface', () => ({
  closeControlSurface: vi.fn(),
  navigateBackgroundSurface: vi.fn(),
  openControlSurface: vi.fn(),
  restoreBackgroundContent: vi.fn(),
  restoreSurface: vi.fn(),
  setBackgroundSurface: vi.fn(),
  setWidgetSurface: vi.fn(),
}))

vi.mock('src/features/background', () => ({getBackgroundRepository: vi.fn()}))

beforeEach(() => {
  localStorage.clear()
  vi.stubGlobal('screen', {availHeight: 900, availLeft: 0, availTop: 0, availWidth: 1440})
  vi.mocked(closeControlSurface).mockResolvedValue()
  vi.mocked(navigateBackgroundSurface).mockResolvedValue()
  vi.mocked(openControlSurface).mockResolvedValue({created: true})
  vi.mocked(restoreBackgroundContent).mockResolvedValue()
  vi.mocked(restoreSurface).mockResolvedValue()
  vi.mocked(setBackgroundSurface).mockResolvedValue()
  vi.mocked(setWidgetSurface).mockResolvedValue()
  vi.mocked(getBackgroundRepository).mockResolvedValue({
    read: vi.fn(async () => ({
      items: [],
      preferences: {mode: 'character', websiteUrl: null},
    })),
  } as never)
})

afterEach(() => {
  vi.clearAllMocks()
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
})

describe('applyDesktopMode', () => {
  it('should apply saved visibility changes even when toggled while a native close is pending', async () => {
    const synchronize = createDesktopContentSurfaceSynchronizer({
      playerVisible: true,
      pomodoroVisible: true,
    })
    const closed = Promise.withResolvers<void>()
    vi.mocked(closeControlSurface).mockReturnValueOnce(closed.promise)

    await writePDisplayPreferences({...DEFAULT_P_DISPLAY_PREFERENCES, playerVisible: false})
    const hiding = synchronize(() => true)
    await vi.waitFor(() =>
      expect(closeControlSurface).toHaveBeenCalledWith({label: 'desktop-player'}),
    )

    await writePDisplayPreferences({
      ...DEFAULT_P_DISPLAY_PREFERENCES,
      playerVisible: true,
      pomodoroVisible: false,
    })
    const showing = synchronize(() => true)
    expect(openControlSurface).not.toHaveBeenCalled()
    closed.resolve()
    await Promise.all([hiding, showing])

    expect(openControlSurface).toHaveBeenCalledExactlyOnceWith(
      expect.objectContaining({label: 'desktop-player'}),
    )
    expect(closeControlSurface).toHaveBeenLastCalledWith({label: 'desktop-pomodoro'})
  })

  it('should restore the normal window before controller cleanup', async () => {
    await expect(applyDesktopMode('normal')).resolves.toBe(false)
    expect(restoreBackgroundContent).not.toHaveBeenCalled()
    expect(restoreSurface).toHaveBeenCalledWith({label: 'background'})
    expect(closeControlSurface).not.toHaveBeenCalled()
  })

  it('should size the mini widget before controller cleanup', async () => {
    await applyDesktopMode('widget')

    expect(closeControlSurface).not.toHaveBeenCalled()
    expect(setWidgetSurface).toHaveBeenCalledWith({
      cornerRadius: 20,
      height: 520,
      label: 'background',
      width: 420,
    })
  })

  it('should close content before publication and settings after publication', async () => {
    await prepareDesktopModeTransition('interactiveDesktop')
    expect(closeControlSurface).toHaveBeenNthCalledWith(1, {label: 'desktop-player'})
    expect(closeControlSurface).toHaveBeenNthCalledWith(2, {label: 'desktop-pomodoro'})

    vi.mocked(closeControlSurface).mockClear()
    await finishDesktopModeTransition('widget')
    expect(closeControlSurface).toHaveBeenCalledWith({label: 'desktop-settings'})

    vi.mocked(closeControlSurface).mockRejectedValueOnce(new Error('native close failed'))
    await expect(finishDesktopModeTransition('normal')).rejects.toThrow('native close failed')
  })

  it('should keep controls open in desktop mode', async () => {
    await prepareDesktopModeTransition('desktop')
    await finishDesktopModeTransition('desktop')
    expect(closeControlSurface).not.toHaveBeenCalled()
  })

  it('should preserve every content-surface close failure', async () => {
    vi.mocked(closeControlSurface)
      .mockRejectedValueOnce(new Error('player close failed'))
      .mockRejectedValueOnce(new Error('Pomodoro close failed'))

    const transition = prepareDesktopModeTransition('normal')
    await expect(transition).rejects.toBeInstanceOf(AggregateError)
    await expect(transition).rejects.toThrow(
      'One or more desktop control surfaces could not be closed',
    )
  })

  it('should apply a pass-through background before opening three positioned surfaces', async () => {
    await applyDesktopMode('desktop')

    expect(openControlSurface).toHaveBeenNthCalledWith(1, {
      height: 340,
      label: 'desktop-player',
      path: '/desktop/player/',
      width: 520,
      x: 24,
      y: 536,
    })
    expect(openControlSurface).toHaveBeenNthCalledWith(2, {
      height: 520,
      label: 'desktop-pomodoro',
      path: '/desktop/pomodoro/',
      width: 360,
      x: 540,
      y: 24,
    })
    expect(openControlSurface).toHaveBeenNthCalledWith(3, {
      height: 620,
      label: 'desktop-settings',
      path: '/desktop/settings/',
      width: 480,
      x: 936,
      y: 24,
    })
    expect(setBackgroundSurface).toHaveBeenCalledWith({
      interaction: 'passThrough',
      label: 'background',
    })
    expect(openControlSurface).toHaveBeenCalledTimes(3)
    expect(vi.mocked(setBackgroundSurface).mock.invocationCallOrder[0]).toBeLessThan(
      vi.mocked(openControlSurface).mock.invocationCallOrder[0] ?? Number.MAX_SAFE_INTEGER,
    )
  })

  it('should navigate the background WebView to the saved website in desktop mode', async () => {
    vi.mocked(getBackgroundRepository).mockResolvedValue({
      read: vi.fn(async () => ({
        items: [],
        preferences: {mode: 'website', websiteUrl: 'https://example.com/dashboard'},
      })),
    } as never)

    await expect(applyDesktopMode('desktop')).resolves.toBe(true)

    expect(navigateBackgroundSurface).toHaveBeenCalledWith({
      label: 'background',
      url: 'https://example.com/dashboard',
    })
  })

  it('should keep the app WebView above the website in interactive desktop mode', async () => {
    vi.mocked(getBackgroundRepository).mockResolvedValue({
      read: vi.fn(async () => ({
        items: [],
        preferences: {mode: 'website', websiteUrl: 'https://example.com/dashboard'},
      })),
    } as never)

    await expect(applyDesktopMode('interactiveDesktop')).resolves.toBe(false)

    expect(navigateBackgroundSurface).toHaveBeenCalledWith({
      label: 'background',
      url: 'https://example.com/dashboard',
      useChild: true,
    })
  })

  it('should keep the app WebView above the website in widget mode', async () => {
    vi.mocked(getBackgroundRepository).mockResolvedValue({
      read: vi.fn(async () => ({
        items: [],
        preferences: {mode: 'website', websiteUrl: 'https://example.com/widget'},
      })),
    } as never)

    await expect(applyDesktopMode('widget')).resolves.toBe(false)

    expect(navigateBackgroundSurface).toHaveBeenCalledWith({
      label: 'background',
      url: 'https://example.com/widget',
      useChild: true,
    })
  })

  it('should synchronize a changed website URL while widget mode is active', async () => {
    vi.stubEnv('VITE_POMO_IS_DESKTOP', 'true')
    localStorage.setItem('pomo:desktop-mode:v1', 'widget')
    vi.mocked(getBackgroundRepository).mockResolvedValue({
      read: vi.fn(async () => ({
        items: [],
        preferences: {mode: 'website', websiteUrl: 'https://example.com/updated-widget'},
      })),
    } as never)

    await synchronizeDesktopBackground()

    expect(navigateBackgroundSurface).toHaveBeenCalledWith({
      label: 'background',
      url: 'https://example.com/updated-widget',
      useChild: true,
    })
  })

  it('should synchronize the native website layer in normal desktop mode', async () => {
    vi.stubEnv('VITE_POMO_IS_DESKTOP', 'true')
    localStorage.setItem('pomo:desktop-mode:v1', 'normal')
    vi.mocked(getBackgroundRepository).mockResolvedValue({
      read: vi.fn(async () => ({
        items: [],
        preferences: {mode: 'website', websiteUrl: 'https://example.com/dashboard'},
      })),
    } as never)

    await synchronizeDesktopBackground()

    expect(navigateBackgroundSurface).toHaveBeenCalledWith({
      label: 'background',
      url: 'https://example.com/dashboard',
      useChild: true,
    })
    expect(restoreBackgroundContent).not.toHaveBeenCalled()
  })

  it('should skip a website child sync invalidated while reading its URL', async () => {
    vi.stubEnv('VITE_POMO_IS_DESKTOP', 'true')
    localStorage.setItem('pomo:desktop-mode:v1', 'normal')
    const snapshot = {
      items: [],
      preferences: {mode: 'website' as const, websiteUrl: 'https://example.com/dashboard'},
    }
    const pendingRead = Promise.withResolvers<typeof snapshot>()
    const read = vi.fn().mockReturnValueOnce(pendingRead.promise).mockResolvedValue(snapshot)
    vi.mocked(getBackgroundRepository).mockResolvedValue({read} as never)

    const synchronization = synchronizeDesktopBackground()
    await vi.waitFor(() => expect(read).toHaveBeenCalledOnce())
    await expect(applyDesktopMode('desktop')).resolves.toBe(true)
    pendingRead.resolve(snapshot)
    await synchronization

    expect(navigateBackgroundSurface).toHaveBeenCalledOnce()
    expect(navigateBackgroundSurface).toHaveBeenCalledWith({
      label: 'background',
      url: 'https://example.com/dashboard',
    })
  })

  it('should let the latest sync win when URL reads finish out of order', async () => {
    vi.stubEnv('VITE_POMO_IS_DESKTOP', 'true')
    localStorage.setItem('pomo:desktop-mode:v1', 'normal')
    const firstSnapshot = {
      items: [],
      preferences: {mode: 'website' as const, websiteUrl: 'https://example.com/first-request'},
    }
    const latestSnapshot = {
      items: [],
      preferences: {mode: 'website' as const, websiteUrl: 'https://example.com/latest-request'},
    }
    const firstRead = Promise.withResolvers<typeof firstSnapshot>()
    const read = vi.fn().mockReturnValueOnce(firstRead.promise).mockResolvedValue(latestSnapshot)
    vi.mocked(getBackgroundRepository).mockResolvedValue({read} as never)

    const firstSynchronization = synchronizeDesktopBackground()
    await vi.waitFor(() => expect(read).toHaveBeenCalledOnce())
    const latestSynchronization = synchronizeDesktopBackground()
    await vi.waitFor(() => expect(read).toHaveBeenCalledTimes(2))
    await latestSynchronization
    firstRead.resolve(firstSnapshot)
    await firstSynchronization

    expect(navigateBackgroundSurface).toHaveBeenCalledOnce()
    expect(navigateBackgroundSurface).toHaveBeenCalledWith({
      label: 'background',
      url: 'https://example.com/latest-request',
      useChild: true,
    })
  })

  it('should apply a cached URL again after a different URL starts navigating', async () => {
    vi.stubEnv('VITE_POMO_IS_DESKTOP', 'true')
    localStorage.setItem('pomo:desktop-mode:v1', 'normal')
    const cachedSnapshot = {
      items: [],
      preferences: {mode: 'website' as const, websiteUrl: 'https://example.com/cached'},
    }
    const pendingSnapshot = {
      items: [],
      preferences: {mode: 'website' as const, websiteUrl: 'https://example.com/pending'},
    }
    const read = vi
      .fn()
      .mockResolvedValueOnce(cachedSnapshot)
      .mockResolvedValueOnce(pendingSnapshot)
      .mockResolvedValue(cachedSnapshot)
    vi.mocked(getBackgroundRepository).mockResolvedValue({read} as never)

    await synchronizeDesktopBackground()
    const pendingNavigation = Promise.withResolvers<void>()
    vi.mocked(navigateBackgroundSurface).mockImplementation(async ({url}) => {
      if (url.endsWith('/pending')) {
        await pendingNavigation.promise
      }
    })
    const pendingSynchronization = synchronizeDesktopBackground()
    await vi.waitFor(() => expect(navigateBackgroundSurface).toHaveBeenCalledTimes(2))
    const latestSynchronization = synchronizeDesktopBackground()
    await latestSynchronization
    pendingNavigation.resolve()
    await pendingSynchronization

    expect(navigateBackgroundSurface).toHaveBeenCalledTimes(3)
    expect(navigateBackgroundSurface).toHaveBeenNthCalledWith(3, {
      label: 'background',
      url: 'https://example.com/cached',
      useChild: true,
    })
  })

  it('should skip restoring a background when its sync is invalidated while reading its URL', async () => {
    vi.stubEnv('VITE_POMO_IS_DESKTOP', 'true')
    localStorage.setItem('pomo:desktop-mode:v1', 'normal')
    const snapshot = {
      items: [],
      preferences: {mode: 'character' as const, websiteUrl: null},
    }
    const pendingRead = Promise.withResolvers<typeof snapshot>()
    const read = vi.fn().mockReturnValueOnce(pendingRead.promise).mockResolvedValue(snapshot)
    vi.mocked(getBackgroundRepository).mockResolvedValue({read} as never)

    const synchronization = synchronizeDesktopBackground()
    await vi.waitFor(() => expect(read).toHaveBeenCalledOnce())
    await expect(applyDesktopMode('desktop')).resolves.toBe(false)
    pendingRead.resolve(snapshot)
    await synchronization

    expect(restoreBackgroundContent).toHaveBeenCalledOnce()
  })

  it('should avoid duplicate native navigation for the same saved website URL', async () => {
    vi.stubEnv('VITE_POMO_IS_DESKTOP', 'true')
    localStorage.setItem('pomo:desktop-mode:v1', 'normal')
    vi.mocked(getBackgroundRepository).mockResolvedValue({
      read: vi.fn(async () => ({
        items: [],
        preferences: {mode: 'website', websiteUrl: 'https://example.com/deduplicated'},
      })),
    } as never)

    await synchronizeDesktopBackground()
    await synchronizeDesktopBackground()

    expect(navigateBackgroundSurface).toHaveBeenCalledOnce()
  })

  it('should not let an older synchronization overwrite a newer URL', async () => {
    vi.stubEnv('VITE_POMO_IS_DESKTOP', 'true')
    localStorage.setItem('pomo:desktop-mode:v1', 'normal')
    const firstNavigation = Promise.withResolvers<void>()
    const secondNavigation = Promise.withResolvers<void>()
    const read = vi
      .fn()
      .mockResolvedValueOnce({
        items: [],
        preferences: {mode: 'website', websiteUrl: 'https://example.com/first-request'},
      })
      .mockResolvedValueOnce({
        items: [],
        preferences: {mode: 'website', websiteUrl: 'https://example.com/latest-request'},
      })
    vi.mocked(getBackgroundRepository).mockResolvedValue({read} as never)
    vi.mocked(navigateBackgroundSurface).mockImplementation(async ({url}) => {
      if (url.endsWith('/first-request')) {
        await firstNavigation.promise
      } else {
        await secondNavigation.promise
      }
    })

    const firstSynchronization = synchronizeDesktopBackground()
    await vi.waitFor(() => expect(navigateBackgroundSurface).toHaveBeenCalledOnce())
    const secondSynchronization = synchronizeDesktopBackground()
    await vi.waitFor(() => expect(navigateBackgroundSurface).toHaveBeenCalledTimes(2))

    secondNavigation.resolve()
    await secondSynchronization
    firstNavigation.resolve()
    await firstSynchronization

    vi.mocked(getBackgroundRepository).mockResolvedValue({
      read: vi.fn(async () => ({
        items: [],
        preferences: {mode: 'website', websiteUrl: 'https://example.com/latest-request'},
      })),
    } as never)
    await synchronizeDesktopBackground()

    expect(navigateBackgroundSurface).toHaveBeenCalledTimes(2)
  })

  it('should forward the latest saved website URL on every synchronization', async () => {
    vi.stubEnv('VITE_POMO_IS_DESKTOP', 'true')
    localStorage.setItem('pomo:desktop-mode:v1', 'normal')
    const read = vi
      .fn()
      .mockResolvedValueOnce({
        items: [],
        preferences: {mode: 'website', websiteUrl: 'https://example.com/first'},
      })
      .mockResolvedValueOnce({
        items: [],
        preferences: {mode: 'website', websiteUrl: 'https://example.com/second'},
      })
    vi.mocked(getBackgroundRepository).mockResolvedValue({read} as never)

    await synchronizeDesktopBackground()
    await synchronizeDesktopBackground()

    expect(navigateBackgroundSurface).toHaveBeenNthCalledWith(1, {
      label: 'background',
      url: 'https://example.com/first',
      useChild: true,
    })
    expect(navigateBackgroundSurface).toHaveBeenNthCalledWith(2, {
      label: 'background',
      url: 'https://example.com/second',
      useChild: true,
    })
  })

  it('should restore the local background document when a non-website background is selected', async () => {
    vi.stubEnv('VITE_POMO_IS_DESKTOP', 'true')
    localStorage.setItem('pomo:desktop-mode:v1', 'desktop')

    await synchronizeDesktopBackground()

    expect(restoreBackgroundContent).toHaveBeenCalledWith({label: 'background'})
    expect(navigateBackgroundSurface).not.toHaveBeenCalled()
  })

  it.each([
    {labels: ['desktop-settings'], playerVisible: false, pomodoroVisible: false},
    {labels: ['desktop-player', 'desktop-settings'], playerVisible: true, pomodoroVisible: false},
    {labels: ['desktop-pomodoro', 'desktop-settings'], playerVisible: false, pomodoroVisible: true},
  ])(
    'should open only enabled surfaces for $playerVisible / $pomodoroVisible',
    async ({playerVisible, pomodoroVisible, labels}) => {
      await writePDisplayPreferences({
        ...DEFAULT_P_DISPLAY_PREFERENCES,
        playerVisible,
        pomodoroVisible,
      })

      await applyDesktopMode('desktop')

      expect(vi.mocked(openControlSurface).mock.calls.map(([options]) => options.label)).toEqual(
        labels,
      )
    },
  )

  it('should roll back the background and controls when desktop entry fails', async () => {
    const error = new Error('native transition failed')
    vi.mocked(setBackgroundSurface).mockRejectedValue(error)

    await expect(applyDesktopMode('desktop')).rejects.toBe(error)
    expect(closeControlSurface).toHaveBeenCalledWith({label: 'desktop-player'})
    expect(closeControlSurface).toHaveBeenCalledWith({label: 'desktop-pomodoro'})
    expect(closeControlSurface).toHaveBeenCalledWith({label: 'desktop-settings'})
    expect(restoreSurface).toHaveBeenCalledWith({label: 'background'})
  })

  it('should wait for delayed creation before rollback and allow a subsequent entry', async () => {
    const player = Promise.withResolvers<void>()
    const settings = Promise.withResolvers<void>()
    const windows = new Set<string>()
    const error = new Error('settings creation failed')
    vi.mocked(openControlSurface).mockImplementation(async ({label}) => {
      if (label === 'desktop-player') {
        await player.promise
      }
      if (label === 'desktop-settings') {
        await settings.promise
      }
      windows.add(label)
      return {created: true}
    })
    vi.mocked(closeControlSurface).mockImplementation(async ({label}) => {
      windows.delete(label)
    })
    const transition = applyDesktopMode('desktop')
    const outcome = transition.catch((failure: unknown) => failure)
    await vi.waitFor(() => expect(openControlSurface).toHaveBeenCalledTimes(3))
    settings.reject(error)
    // Drain the failed open and its rollback before allowing the late native creation.
    await new Promise<void>((resolve) => {
      setTimeout(resolve, 0)
    })
    const earlyCleanup = vi.mocked(closeControlSurface).mock.calls.length
    player.resolve()
    expect(await outcome).toBe(error)
    expect(earlyCleanup).toBe(0)
    expect([...windows]).toEqual([])
    expect(restoreSurface).toHaveBeenCalledWith({label: 'background'})

    await applyDesktopMode('normal')
    await prepareDesktopModeTransition('normal')
    await finishDesktopModeTransition('normal')
    vi.mocked(openControlSurface).mockImplementation(async ({label}) => {
      windows.add(label)
      return {created: true}
    })
    await applyDesktopMode('desktop')
    expect([...windows].sort()).toEqual(['desktop-player', 'desktop-pomodoro', 'desktop-settings'])
  })

  it.each([false, true])(
    'should preserve multiple open failures with cleanup failure %s',
    async (cleanupFails) => {
      const playerError = new Error('player creation failed')
      const settingsError = new Error('settings creation failed')
      const cleanupError = new Error('player close failed')
      const restoreError = new Error('background restore failed')
      vi.mocked(openControlSurface)
        .mockRejectedValueOnce(playerError)
        .mockResolvedValueOnce({created: true})
        .mockRejectedValueOnce(settingsError)
      if (cleanupFails) {
        vi.mocked(closeControlSurface).mockRejectedValueOnce(cleanupError)
        vi.mocked(restoreSurface).mockRejectedValueOnce(restoreError)
      }
      const entryError = new AggregateError(
        [playerError, settingsError],
        'One or more desktop control surfaces could not be opened',
      )
      await expect(applyDesktopMode('desktop')).rejects.toMatchObject(
        cleanupFails
          ? {errors: [entryError, cleanupError, restoreError]}
          : {errors: [playerError, settingsError]},
      )
      expect(closeControlSurface).toHaveBeenCalledTimes(3)
      expect(restoreSurface).toHaveBeenCalledWith({label: 'background'})
    },
  )

  it('should make the desktop background interactive without opening auxiliary surfaces', async () => {
    await applyDesktopMode('interactiveDesktop')

    expect(setBackgroundSurface).toHaveBeenCalledWith({
      interaction: 'interactive',
      label: 'background',
    })
    expect(openControlSurface).not.toHaveBeenCalled()
  })

  it('should close the desktop settings surface for an interactive website background', async () => {
    vi.mocked(getBackgroundRepository).mockResolvedValue({
      read: vi.fn(async () => ({
        items: [],
        preferences: {mode: 'website', websiteUrl: 'https://example.com/dashboard'},
      })),
    } as never)

    await expect(applyDesktopMode('interactiveDesktop')).resolves.toBe(false)
    expect(openControlSurface).not.toHaveBeenCalled()

    vi.mocked(closeControlSurface).mockClear()
    await finishDesktopModeTransition('interactiveDesktop')
    expect(closeControlSurface).toHaveBeenCalledWith({label: 'desktop-settings'})
  })

  it('should keep the main surface as owner for an interactive website background', async () => {
    vi.mocked(getBackgroundRepository).mockResolvedValue({
      read: vi.fn(async () => ({
        items: [],
        preferences: {mode: 'website', websiteUrl: 'https://example.com/dashboard'},
      })),
    } as never)

    await expect(shouldHandoffDesktopModeOwner('interactiveDesktop')).resolves.toBe(false)
  })

  it('should keep every initial surface inside a smaller work area', async () => {
    vi.stubGlobal('screen', {availHeight: 200, availWidth: 200})

    await applyDesktopMode('desktop')

    expect(openControlSurface).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({label: 'desktop-player', x: 0, y: 0}),
    )
    expect(openControlSurface).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({label: 'desktop-pomodoro', x: 0, y: 0}),
    )
    expect(openControlSurface).toHaveBeenNthCalledWith(
      3,
      expect.objectContaining({label: 'desktop-settings', x: 0, y: 0}),
    )
  })

  it('should read one work-area snapshot before native changes', async () => {
    const read = vi.fn()
    vi.stubGlobal('screen', {
      get availHeight() {
        read('height')
        return 900
      },
      get availLeft() {
        read('left')
        return 0
      },
      get availTop() {
        read('top')
        return 0
      },
      get availWidth() {
        read('width')
        return 1440
      },
    })
    const expected = [['height'], ['left'], ['top'], ['width']]
    vi.mocked(restoreBackgroundContent).mockImplementation(async () => {
      expect(read.mock.calls).toEqual(expected)
    })

    await applyDesktopMode('desktop')

    expect(read.mock.calls).toEqual(expected)
  })

  it('should propagate a screen read failure before entering native rollback', async () => {
    const failure = new Error('screen is unavailable')
    vi.stubGlobal('screen', {
      get availHeight() {
        throw failure
      },
    })

    await expect(applyDesktopMode('desktop')).rejects.toBe(failure)

    expect(restoreBackgroundContent).not.toHaveBeenCalled()
    expect(setBackgroundSurface).not.toHaveBeenCalled()
    expect(openControlSurface).not.toHaveBeenCalled()
    expect(closeControlSurface).not.toHaveBeenCalled()
    expect(restoreSurface).not.toHaveBeenCalled()
  })

  it('should preserve entry and rollback failures together', async () => {
    vi.mocked(setBackgroundSurface).mockRejectedValueOnce(new Error('native transition failed'))
    vi.mocked(closeControlSurface).mockRejectedValueOnce(new Error('native close failed'))

    const transition = applyDesktopMode('desktop')

    await expect(transition).rejects.toThrow('Desktop mode entry and rollback failed')
    await expect(transition).rejects.toBeInstanceOf(AggregateError)
    expect(restoreSurface).toHaveBeenCalledWith({label: 'background'})
  })

  it('should preserve exhaustive diagnostics for an unsupported runtime value', async () => {
    await expect(applyDesktopMode('unsupported' as never)).resolves.toBe('unsupported')
  })
})
