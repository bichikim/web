/** @vitest-environment jsdom */
import '@testing-library/jest-dom/vitest'
import {fireEvent, render, screen, within} from '@solidjs/testing-library'
import {beforeEach, describe, expect, it, vi} from 'vitest'
import {createGame} from '../../game/create'
import {captureMothership} from '../../game/mothership-fleet'
import {createSignal, flush} from 'solid-js'
import {SFlightHeader} from '../SFlightHeader'

const initial = createGame({cause: 'flare', seed: 731})

describe('SFlightHeader', () => {
  beforeEach(() => {
    Object.defineProperty(HTMLElement.prototype, 'hidePopover', {
      configurable: true,
      value: vi.fn(),
    })
  })
  it('should show the ship’s daily generation and list source generation and consumption separately', () => {
    const state = {
      ...initial,
      commanders: initial.commanders?.map((commander) => ({...commander, site: initial.shipId!})),
      energy: 25,
      generated: 30,
      hull: 100,
      mothership: {kind: 'ready' as const},
      upkeep: 5,
    }
    render(() => <SFlightHeader planned={state} onLocate={vi.fn()} />)
    const energy = screen.getByRole('button', {name: '에너지'})
    expect(within(energy).getByTestId('energy')).toHaveTextContent('25')
    expect(energy).toHaveTextContent('+1/일')
    fireEvent.click(energy)
    const sources = within(screen.getByRole('dialog', {name: '에너지'})).getAllByRole('listitem')
    expect(sources[0]).toHaveTextContent('발전량1/일')
    expect(sources[0]).toHaveTextContent('소비량0.167/일')
    expect(sources[1]).toHaveTextContent('발전량1.2/일')
  })
  it('should show only unassigned adults within reach over the entire population', () => {
    const state = {
      ...initial,
      children: 3,
      hull: 100,
      mothership: {kind: 'ready' as const},
      planets: [
        {...initial.planets[0], professions: {crew: 10, researcher: 10, worker: 80}},
        {...initial.planets[1], colony: true, population: 12, system: 's-1' as const},
        ...initial.planets.slice(2),
      ],
      population: 20,
      professions: {crew: 6, researcher: 0, worker: 4},
      training: {
        amount: 2,
        progress: 0,
        required: 1,
        source: 'population' as const,
        target: 'worker' as const,
      },
    }
    const onLocate = vi.fn()
    render(() => <SFlightHeader planned={state} onLocate={onLocate} />)
    expect(screen.getByRole('button', {name: '인구'})).toHaveTextContent('108 / 235')
    fireEvent.click(screen.getByRole('button', {name: '인구'}))
    const sources = within(screen.getByRole('dialog', {name: '인구'}))
    const remote = sources.getByRole('button', {name: new RegExp(initial.planets[1].name)})
    expect(remote).toBeEnabled()
    expect(remote).toHaveClass('opacity-40')
    fireEvent.click(remote)
    expect(onLocate).toHaveBeenLastCalledWith(initial.planets[1].id)
    expect(screen.getByRole('button', {name: '인구'})).toHaveTextContent('108 / 235')
    expect(screen.queryByText('고향 인구')).not.toBeInTheDocument()
    expect(screen.queryByText('총인구')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', {name: '승리 정보'})).not.toBeInTheDocument()
  })
  it('should switch access with the chief between a fleet ship and a colony in different systems', () => {
    const home = {...initial.planets[0], professions: {crew: 20, researcher: 0, worker: 80}}
    const distant = {...initial.planets[1], colony: true, population: 40, system: 's-1'}
    const chiefShip = captureMothership({
      ...initial,
      cargo: {...initial.cargo, metal: 9},
      energy: 20,
      generated: 30,
      hull: 100,
      location: {kind: 'orbit', planet: distant.id, system: distant.system},
      mothership: {kind: 'ready'},
      population: 12,
      shipId: 'chief-ship',
      upgrades: ['logistics'],
    })
    const [state, setState] = createSignal({
      ...initial,
      commanders: [{name: '토니', role: 'chief' as const, site: chiefShip.shipId}],
      fleet: [chiefShip],
      planets: [home, distant],
    })
    render(() => <SFlightHeader planned={state()} />)
    const metal = screen.getByRole('button', {name: '금속'})
    const population = screen.getByRole('button', {name: '인구'})
    expect(metal).toHaveTextContent('금속9')
    expect(population).toHaveTextContent('52 / 252')
    expect(screen.getByTestId('energy')).toHaveTextContent('20')
    const sources = within(screen.getByRole('dialog', {name: '금속'}))
    expect(sources.getByRole('button', {name: new RegExp(home.name)})).toHaveClass('opacity-40')

    setState((current) => ({
      ...current,
      commanders: [{...current.commanders[0], site: home.id}],
    }))
    flush()
    expect(metal).toHaveTextContent('금속300')
    expect(population).toHaveTextContent('100 / 252')
    expect(sources.getByRole('button', {name: new RegExp(home.name)})).not.toHaveClass('opacity-40')
  })
  it('should select a usable resource origin and disable the unimplemented rare resource entry', () => {
    const state = createGame({cause: 'flare', seed: 731})
    const onLocate = vi.fn()
    render(() => <SFlightHeader planned={state} onLocate={onLocate} />)
    expect(screen.getByRole('button', {name: '희귀 재료'})).toBeDisabled()
    expect(screen.getByRole('button', {name: '희귀 재료'})).toHaveAttribute('title', '미구현')
    fireEvent.click(screen.getByRole('button', {name: '금속'}))
    fireEvent.click(
      within(screen.getByRole('dialog', {name: '금속'})).getByRole('button', {
        name: new RegExp(state.planets[0].name),
      }),
    )
    expect(onLocate).toHaveBeenLastCalledWith(state.origin.planet)
  })
})
