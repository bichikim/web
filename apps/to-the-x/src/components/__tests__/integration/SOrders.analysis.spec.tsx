/** @vitest-environment jsdom */
import '@testing-library/jest-dom/vitest'
import {fireEvent, render, screen} from '@solidjs/testing-library'
import {createRoot, onCleanup} from 'solid-js'
import {afterEach, expect, it, vi} from 'vitest'
import {mockJourneyFetch} from '../../../__tests__/journey-fetch'
import {createReadyGame} from '../../../game/__tests__/fixtures/departure'
import {encodeSave} from '../../../game/save'
import {useGame} from '../../../use-game'
import {targetOptions} from '../../command'
import {SOrders} from '../../SOrders'

const ready = createReadyGame({cause: 'flare', seed: 731})
const analysisTarget = targetOptions(ready, 'analyze')[0].value

afterEach(() => {
  localStorage.clear()
  vi.unstubAllGlobals()
})

it('hides an analysis after the server applies that command', async () => {
  mockJourneyFetch()
  const {game, dispose} = createRoot((dispose) => ({dispose, game: useGame()}))
  await game.restore(encodeSave(ready))
  render(() => {
    onCleanup(dispose)
    return (
      <SOrders
        actual={game.state()!}
        planned={game.projected()!}
        game={game}
        selection={analysisTarget}
      />
    )
  })
  fireEvent.focus(screen.getByRole('combobox', {name: '명령'}))
  expect(screen.getByRole('option', {name: '항성계 분석'})).toBeInTheDocument()
  expect(await game.queue({target: analysisTarget, type: 'analyze'})).toBe(true)
  expect(screen.queryByRole('option', {name: '항성계 분석'})).not.toBeInTheDocument()
})
