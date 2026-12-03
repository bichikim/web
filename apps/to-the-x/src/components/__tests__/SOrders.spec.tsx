/** @vitest-environment jsdom */
import '@testing-library/jest-dom/vitest'
import {fireEvent, render, screen, waitFor, within} from '@solidjs/testing-library'
import {createRoot} from 'solid-js'
import {afterEach, describe, expect, it, vi} from 'vitest'
import {mockJourneyFetch} from '../../__tests__/journey-fetch'
import {createGame} from '../../game/create'
import {completeFastWork} from '../../game/resolve-turn'
import {encodeSave} from '../../game/save'
import {useGame} from '../../use-game'
import {SOrders} from '../SOrders'

const initial = createGame({cause: 'flare', galaxy: 'spiral', seed: 731})
const setup = async () => {
  const change = mockJourneyFetch()
  const {game, dispose} = createRoot((dispose) => ({dispose, game: useGame()}))
  await game.restore(encodeSave(initial))
  render(() => (
    <SOrders actual={game.state()!} planned={game.projected()!} game={game} selection="" />
  ))
  return {change, dispose, game}
}
afterEach(() => {
  localStorage.clear()
  vi.unstubAllGlobals()
})

describe('SOrders', () => {
  it('starts a command from the terminal and removes it on authoritative completion', async () => {
    const clock = vi.spyOn(Date, 'now').mockReturnValue(60_000)
    const {change, dispose, game} = await setup()
    try {
      const input = screen.getByRole('combobox', {name: '명령'})
      fireEvent.input(input, {target: {value: '모함'}})
      fireEvent.keyDown(input, {key: 'Enter'})
      const target = `${initial.planets[0].name} · 우주정거장`
      fireEvent.click(screen.getByRole('option', {name: target}))
      fireEvent.click(screen.getByRole('button', {name: /명령 시작/u}))
      const ongoing = await screen.findByRole('list', {name: '진행 중인 명령'})
      expect(within(ongoing).getByText(`${game.state()!.shipName} 건조`)).toBeInTheDocument()
      expect(within(ongoing).getByText(target)).toBeInTheDocument()
      expect(within(ongoing).getByText('에너지 0.133/일')).toBeInTheDocument()
      expect(ongoing).toHaveTextContent('남은 48분')
      expect(screen.queryByRole('button', {name: /턴 마무리/u})).not.toBeInTheDocument()
      change(completeFastWork(game.state()!))
      await waitFor(() => expect(ongoing).not.toBeInTheDocument())
      expect(game.state()?.turn).toBe(initial.turn)
    } finally {
      dispose()
      clock.mockRestore()
    }
  })
  it('applies pause, resume and abandon through the active task controls', async () => {
    const {dispose, game} = await setup()
    try {
      await game.queue({type: 'mothership'})
      const ongoing = screen.getByRole('list', {name: '진행 중인 명령'})
      fireEvent.click(within(ongoing).getByRole('button', {name: /건조.*일시 중지$/u}))
      await within(ongoing).findByRole('button', {name: /건조.*재개$/u})
      expect(game.state()?.pausedTasks).toEqual(['mothership'])
      fireEvent.click(within(ongoing).getByRole('button', {name: /건조.*재개$/u}))
      await waitFor(() => expect(game.state()?.pausedTasks).toEqual([]))
      fireEvent.click(within(ongoing).getByRole('button', {name: /건조.*포기$/u}))
      await waitFor(() => expect(game.state()?.mothership.kind).toBe('unbuilt'))
      expect(ongoing).not.toBeInTheDocument()
    } finally {
      dispose()
    }
  })
})
