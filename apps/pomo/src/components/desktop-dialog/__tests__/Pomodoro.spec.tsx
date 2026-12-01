/** @vitest-environment jsdom */

import {fireEvent, render, screen, waitFor} from '@solidjs/testing-library'
import {PreferenceProvider} from 'src/hooks/use-preference'
import {afterEach, beforeEach, expect, it, vi} from 'vitest'

import {closeDesktopDialog} from '../../../features/desktop-mode/dialogs'
import {PPomodoro} from '../../p-pomodoro/PPomodoro'
import {DesktopPomodoroDialog} from '../Pomodoro'

vi.mock('../../../features/desktop-mode/dialogs', () => ({closeDesktopDialog: vi.fn()}))
vi.mock('../../p-pomodoro/PPomodoro', () => ({PPomodoro: vi.fn()}))

beforeEach(() => {
  vi.mocked(closeDesktopDialog).mockResolvedValue(undefined)
})

afterEach(() => {
  vi.clearAllMocks()
  localStorage.clear()
})

it('should render the configured desktop Pomodoro style and close its native window', async () => {
  localStorage.setItem('pomo:focus-room-scene-style:v1', JSON.stringify('scribble'))
  render(() => <DesktopPomodoroDialog />, {wrapper: PreferenceProvider})

  const props = vi.mocked(PPomodoro).mock.lastCall?.[0]
  expect(props?.desktopDialog).toBe(true)
  await waitFor(() => expect(props?.sceneStyle).toBe('scribble'), {interval: 1})

  fireEvent.click(screen.getByRole('button'))

  expect(closeDesktopDialog).toHaveBeenCalledExactlyOnceWith('pomodoro')
})
