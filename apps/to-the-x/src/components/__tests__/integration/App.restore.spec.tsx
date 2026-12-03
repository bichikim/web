/** @vitest-environment jsdom */
import '@testing-library/jest-dom/vitest'
import {fireEvent, render, screen, waitFor} from '@solidjs/testing-library'
import {afterEach, beforeEach, expect, it, vi} from 'vitest'
import {mockJourneyFetch} from '../../../__tests__/journey-fetch'
import {App} from '../../../App'
import {createGame, encodeSave} from '../../../game/engine'

vi.mock('../../SChart', () => ({SChart: () => null}))
vi.mock('../../SEncyclopedia', () => ({SEncyclopedia: () => null}))
const saved = encodeSave(createGame({cause: 'flare', seed: 731}))
afterEach(() => {
  localStorage.clear()
  vi.unstubAllGlobals()
})
beforeEach(() => {
  mockJourneyFetch()
  globalThis.history.replaceState(null, '', '#')
  localStorage.setItem('to-the-x:auto:v1', saved)
  localStorage.setItem('to-the-x:manual:v1', saved)
  Object.defineProperty(HTMLElement.prototype, 'scrollTo', {configurable: true, value: vi.fn()})
  Object.defineProperty(HTMLElement.prototype, 'showPopover', {configurable: true, value: vi.fn()})
  Object.defineProperty(HTMLElement.prototype, 'hidePopover', {configurable: true, value: vi.fn()})
  Object.defineProperty(HTMLDialogElement.prototype, 'showModal', {
    configurable: true,
    value() {
      this.open = true
    },
  })
  Object.defineProperty(HTMLDialogElement.prototype, 'close', {
    configurable: true,
    value() {
      this.open = false
    },
  })
})

it('should discard unfinished command blocks when restoring even the same saved world', async () => {
  render(() => <App />)
  const input = await screen.findByRole('combobox', {name: '명령'})
  fireEvent.input(input, {target: {value: '시설 건설'}})
  fireEvent.keyDown(input, {key: 'Enter'})
  expect(screen.getByRole('button', {name: '시설 건설 삭제'})).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button', {name: '설정'}))
  fireEvent.click(screen.getByRole('button', {name: '수동 저장 불러오기'}))
  await waitFor(() =>
    expect(screen.queryByRole('button', {name: '시설 건설 삭제'})).not.toBeInTheDocument(),
  )
  expect(screen.getByRole('combobox', {name: '명령'})).toHaveValue('')
})

it('should preserve unfinished game commands and saved progress across experiment routes', async () => {
  render(() => <App />)
  const input = await screen.findByRole('combobox', {name: '명령'})
  fireEvent.input(input, {target: {value: '시설 건설'}})
  fireEvent.keyDown(input, {key: 'Enter'})
  expect(screen.getByRole('button', {name: '시설 건설 삭제'})).toBeInTheDocument()
  globalThis.history.replaceState(null, '', '#/experiments/event-composition')
  fireEvent(globalThis.window, new HashChangeEvent('hashchange'))
  expect(screen.getByRole('heading', {level: 1, name: '이벤트 조합'})).toBeInTheDocument()
  fireEvent.input(screen.getByRole('spinbutton', {name: '무작위 조합 시드'}), {
    target: {value: '17'},
  })
  expect(localStorage.getItem('to-the-x:auto:v1')).toBe(saved)
  globalThis.history.replaceState(null, '', '#')
  fireEvent(globalThis.window, new HashChangeEvent('hashchange'))
  expect(screen.getByRole('button', {name: '시설 건설 삭제'})).toBeInTheDocument()
  expect(screen.getByTestId('turn')).toHaveTextContent('여정 1일째')
})
