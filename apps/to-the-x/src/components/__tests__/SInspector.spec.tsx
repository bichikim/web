/** @vitest-environment jsdom */
import '@testing-library/jest-dom/vitest'
import {fireEvent, render, screen, within} from '@solidjs/testing-library'
import {createSignal, flush} from 'solid-js'
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest'
import {createGame} from '../../game/create'
import {SInspector} from '../SInspector'
import {copyGame} from '../../game/state'

const state = createGame({cause: 'flare', seed: 731})
beforeEach(() => {
  Object.defineProperty(HTMLElement.prototype, 'scrollTo', {configurable: true, value: vi.fn()})
})
afterEach(() => vi.unstubAllGlobals())
describe('SInspector', () => {
  it('should refresh the active tab when a section above it grows', () => {
    let notify: (() => void) | undefined
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(callback: () => void) {
          notify = callback
        }
        disconnect() {}
        observe() {}
      },
    )
    render(() => <SInspector state={state} selection={state.origin.planet} view="system" />)
    const overview = screen.getByRole('region', {name: '개요'})
    const host = overview.parentElement!
    const resources = screen.getByRole('region', {name: '자원'})
    Object.defineProperties(host, {
      clientHeight: {value: 200},
      scrollHeight: {value: 1600},
      scrollTop: {value: 500, writable: true},
    })
    Array.from(host.children).forEach((section, index) => {
      Object.defineProperty(section, 'offsetTop', {configurable: true, value: index * 200})
    })
    fireEvent.scroll(host)
    const resourcesButton = screen.getByRole('button', {name: '자원'})
    expect(resourcesButton).toHaveAttribute('aria-pressed', 'true')

    Object.defineProperty(resources, 'offsetTop', {configurable: true, value: 550})
    notify?.()
    flush()
    expect(resourcesButton).toHaveAttribute('aria-pressed', 'false')
    expect(screen.getByRole('button', {name: '효과'})).toHaveAttribute('aria-pressed', 'true')
  })

  it('should show applied effects in a separate anchored group and hide it for an unaffected target', () => {
    const [selection, setSelection] = createSignal(state.origin.planet)
    render(() => <SInspector state={state} selection={selection()} view="system" />)
    expect(
      within(screen.getByRole('navigation', {name: '정보 분류'}))
        .getAllByRole('button')
        .map((button) => button.textContent),
    ).toEqual(['개요', '효과', '자원', '생산', '설비'])
    const overview = screen.getByRole('region', {name: '개요'})
    expect(within(overview).queryByRole('link', {name: '멸망의 공포'})).not.toBeInTheDocument()
    const effects = screen.getByRole('region', {name: '효과'})
    expect(within(effects).getByText('무한')).toBeInTheDocument()
    expect(within(effects).getAllByText('제거 불가')).toHaveLength(2)
    expect(effects.parentElement).toBe(overview.parentElement)
    expect(overview.nextElementSibling).toBe(effects)
    const link = within(effects).getByRole('link', {name: '멸망의 공포'})
    expect(link).toHaveAttribute('href', '#/encyclopedia/effects/fear-of-extinction')
    expect(link.querySelector('img')).toHaveAttribute(
      'src',
      expect.stringContaining('fear-of-extinction.png'),
    )
    const button = within(screen.getByRole('navigation', {name: '정보 분류'})).getByRole('button', {
      name: '효과',
    })
    expect(button).toHaveAttribute('aria-controls', effects.id)
    Object.defineProperty(effects, 'offsetTop', {configurable: true, value: 700})
    fireEvent.click(button)
    expect(overview.parentElement!.scrollTo).toHaveBeenLastCalledWith({
      behavior: 'smooth',
      top: 700,
    })
    expect(button).toHaveAttribute('aria-pressed', 'true')
    const unaffected = state.planets.find((planet) => planet.id !== state.origin.planet)!
    setSelection(unaffected.id)
    flush()
    expect(screen.queryByRole('button', {name: '효과'})).not.toBeInTheDocument()
    expect(screen.queryByRole('region', {name: '효과'})).not.toBeInTheDocument()
    expect(screen.getByRole('button', {name: '개요'})).toHaveAttribute('aria-pressed', 'true')
  })
  it('should update the remaining days while keeping the effect section mounted', () => {
    const [day, setDay] = createSignal(14)
    render(() => (
      <SInspector state={state} selection={state.origin.planet} view="system" monthDay={day()} />
    ))
    const effects = screen.getByRole('region', {name: '효과'})
    expect(within(effects).getByRole('link', {name: '항성 폭주까지'})).toBeInTheDocument()
    expect(within(effects).getByText('287일')).toBeInTheDocument()
    setDay(15)
    flush()
    expect(screen.getByRole('region', {name: '효과'})).toBe(effects)
    expect(within(effects).getByText('286일')).toBeInTheDocument()
  })
  it('should keep all nonempty groups in one scroll area and use the fixed buttons to scroll to them', () => {
    render(() => <SInspector state={state} selection={state.origin.planet} view="system" />)
    const overview = screen.getByRole('region', {name: '개요'})
    const resources = screen.getByRole('region', {name: '자원'})
    const facilities = screen.getByRole('region', {name: '설비'})
    const scroll = overview.parentElement!
    expect(resources.parentElement).toBe(scroll)
    expect(facilities.parentElement).toBe(scroll)
    expect(scroll).not.toContainElement(screen.getByRole('navigation', {name: '정보 분류'}))
    Object.defineProperty(resources, 'offsetTop', {configurable: true, value: 400})
    fireEvent.click(screen.getByRole('button', {name: '자원'}))
    expect(scroll.scrollTo).toHaveBeenLastCalledWith({behavior: 'smooth', top: 400})
    expect(overview).toBeInTheDocument()
    expect(facilities).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', {name: '설비'}))
    expect(screen.getByRole('button', {name: '설비'})).toHaveAttribute('aria-pressed', 'true')
  })
  it('should hide missing entities instead of rendering absence notices in the right panel', () => {
    const initial = copyGame(state)
    initial.planets[0].drones = 'none'
    const [current, setCurrent] = createSignal(initial)
    render(() => <SInspector state={current()} selection={initial.origin.planet} view="system" />)
    expect(screen.queryByText('드론:')).not.toBeInTheDocument()
    expect(screen.queryByText('없음')).not.toBeInTheDocument()
    setCurrent({
      ...initial,
      planets: initial.planets.map((planet) => ({...planet, drones: 'sleeping'})),
    })
    flush()
    expect(screen.getByText('드론:')).toBeInTheDocument()
    expect(screen.getByText('휴면')).toBeInTheDocument()
    setCurrent({...initial, planets: initial.planets.map((planet) => ({...planet, buildings: []}))})
    flush()
    expect(screen.queryByRole('button', {name: '설비'})).not.toBeInTheDocument()
    expect(screen.queryByText('설비:')).not.toBeInTheDocument()
    expect(screen.queryByText('없음')).not.toBeInTheDocument()
  })
  it('should show assigned workers on each installed facility', () => {
    const current = copyGame(state)
    const farm = current.planets[0].buildings.find((building) => building.kind === 'farm')!
    farm.staff = 4
    render(() => <SInspector state={current} selection={current.origin.planet} view="system" />)
    fireEvent.click(screen.getByRole('button', {name: '설비'}))
    expect(screen.getByText('배치된 작업자 4 / 10')).toBeInTheDocument()
    expect(screen.queryByText(/배치 진행 중/u)).not.toBeInTheDocument()
    expect(screen.getAllByText('배치된 작업자 10 / 10').length).toBeGreaterThan(0)
    expect(screen.queryByText(/건설자/u)).not.toBeInTheDocument()
  })
  it('should hide unknown resource and facility tabs and return to overview when their content disappears', () => {
    const [selection, setSelection] = createSignal(state.origin.system)
    render(() => <SInspector state={state} selection={selection()} view="galaxy" />)
    fireEvent.click(screen.getByRole('button', {name: '설비'}))
    expect(screen.getByRole('button', {name: '설비'})).toHaveAttribute('aria-pressed', 'true')
    setSelection('s-1')
    flush()
    expect(screen.queryByRole('button', {name: '자원'})).not.toBeInTheDocument()
    expect(screen.queryByRole('button', {name: '설비'})).not.toBeInTheDocument()
    expect(screen.getByRole('button', {name: '개요'})).toHaveAttribute('aria-pressed', 'true')
    setSelection(state.origin.system)
    flush()
    expect(screen.getByRole('button', {name: '자원'})).toBeInTheDocument()
    expect(screen.getByRole('button', {name: '설비'})).toBeInTheDocument()
  })
  it('should hide data tabs for an unbuilt mothership and a system star without resources or facilities', () => {
    const [view, setView] = createSignal<'ship' | 'system'>('ship')
    render(() => (
      <SInspector state={state} selection={`star:${state.origin.system}`} view={view()} />
    ))
    expect(screen.queryByRole('button', {name: '자원'})).not.toBeInTheDocument()
    expect(screen.queryByRole('button', {name: '설비'})).not.toBeInTheDocument()
    setView('system')
    flush()
    expect(screen.queryByRole('button', {name: '자원'})).not.toBeInTheDocument()
    expect(screen.queryByRole('button', {name: '설비'})).not.toBeInTheDocument()
  })
  it('should show planet resource and facility lists in the galaxy without operation or survival tabs', () => {
    render(() => <SInspector state={state} selection={state.origin.system} view="galaxy" />)
    const navigation = screen.getByRole('navigation', {name: '정보 분류'})
    expect(within(navigation).queryByRole('button', {name: '운영'})).not.toBeInTheDocument()
    expect(within(navigation).queryByRole('button', {name: '생존'})).not.toBeInTheDocument()
    fireEvent.click(within(navigation).getByRole('button', {name: '자원'}))
    const home = state.planets.find((planet) => planet.id === state.origin.planet)!
    const resources = within(screen.getByRole('region', {name: '자원'}))
    const facilities = within(screen.getByRole('region', {name: '설비'}))
    for (const planet of state.planets) {
      if (planet.surveyed) {
        expect(resources.getByRole('heading', {name: planet.name})).toBeInTheDocument()
      } else {
        expect(resources.queryByRole('heading', {name: planet.name})).not.toBeInTheDocument()
      }
    }
    expect(screen.queryByRole('button', {name: '정보 페이지 다음'})).not.toBeInTheDocument()
    expect(resources.getByText(String(Math.floor(home.deposits.metal)))).toBeInTheDocument()
    fireEvent.click(within(navigation).getByRole('button', {name: '설비'}))
    expect(screen.getByRole('link', {name: '식량 생산 시설 1'})).toBeInTheDocument()
    expect(screen.getByRole('link', {name: '발전 시설 4'})).toBeInTheDocument()
    for (const planet of state.planets.filter((entry) => entry.buildings.length === 0)) {
      expect(facilities.queryByRole('heading', {name: planet.name})).not.toBeInTheDocument()
    }
  })
  it('should keep development in overview and show daily rates in the production section', () => {
    render(() => <SInspector state={state} selection={state.origin.planet} view="colony" />)
    const navigation = screen.getByRole('navigation', {name: '정보 분류'})
    expect(within(navigation).queryByRole('button', {name: '운영'})).not.toBeInTheDocument()
    expect(within(navigation).queryByRole('button', {name: '생존'})).not.toBeInTheDocument()
    expect(screen.getByText('개발 면적:')).toBeInTheDocument()
    expect(screen.queryByText('승리 인정:')).not.toBeInTheDocument()
    expect(screen.queryByText('생존 유지:')).not.toBeInTheDocument()
    expect(screen.queryByText('장기 거점:')).not.toBeInTheDocument()
    const overview = within(screen.getByRole('region', {name: '개요'}))
    expect(overview.queryByText('식량 생산:')).not.toBeInTheDocument()
    expect(overview.queryByText('에너지 여유:')).not.toBeInTheDocument()
    expect(overview.queryByText('자연 식량원 생산:')).not.toBeInTheDocument()
    fireEvent.click(within(navigation).getByRole('button', {name: '생산'}))
    const production = within(screen.getByRole('region', {name: '생산'}))
    expect(production.getByText('식량:')).toBeInTheDocument()
    expect(production.getByText('자연 식량원 생산:')).toBeInTheDocument()
  })
  it('should return to overview when entering the system from a ship operation tab', () => {
    const ready = {...state, mothership: {kind: 'ready' as const}}
    const [view, setView] = createSignal<'ship' | 'system'>('ship')
    render(() => <SInspector state={ready} selection={state.origin.system} view={view()} />)
    fireEvent.click(screen.getByRole('button', {name: '운영'}))
    setView('system')
    flush()
    expect(screen.getByRole('button', {name: '개요'})).toHaveAttribute('aria-pressed', 'true')
    expect(screen.queryByRole('heading', {name: '생존'})).not.toBeInTheDocument()
  })
})
