/** @vitest-environment jsdom */
import '@testing-library/jest-dom/vitest'
import {fireEvent, render, screen, within} from '@solidjs/testing-library'
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest'
import {createSignal, flush} from 'solid-js'
import {discoverSystem} from '../../game/discovery'
import {copyGame} from '../../game/state'
import {createGame} from '../../game/create'
import {galaxyCatalog} from '../../game/generation/galaxy'
import {SChart} from '../SChart'
import {deployedGame} from '../../game/__tests__/fixtures/crafts'
import {selfSupportingFleet} from '../../game/__tests__/fixtures/fleet'
import {SNavigation} from '../SNavigation'
import {populatedSystem} from '../../game/__tests__/fixtures/populated-system'
import {createSettlement} from '../../game/__tests__/fixtures/settlement'
import {chooseSelect} from './select'

vi.mock('../SChart', () => ({SChart: vi.fn()}))

// The GPU boundary emits object-selection and zoom-navigation events.
beforeEach(() => {
  Object.defineProperty(HTMLElement.prototype, 'scrollTo', {configurable: true, value: vi.fn()})
  vi.mocked(SChart).mockImplementation((props) => (
    <>
      <button onClick={() => props.onSelect('s-10')}>원격 별 선택</button>
      <button onClick={() => props.onNavigate({system: 's-10', view: 'system'})}>
        원격 항성계 확대
      </button>
    </>
  ))
})

afterEach(() => vi.clearAllMocks())

const colonyGame = () => {
  const state = createSettlement(200)
  const colony = state.planets.find((planet) => planet.id === 'talassa')!
  const remote = {...colony, id: 'remote-colony', name: '테스트 원격 식민지', system: 's-10'}
  const outpost = {...colony, habitat: 0.8, id: 'outpost', name: '테스트 준식민지'}
  return {
    colony,
    outpost,
    remote,
    state: {...state, planets: [...state.planets, remote, outpost]},
  }
}

describe('SNavigation', () => {
  it.each(['항성계', '성도'])('should open and select a facility from the %s inspector', (view) => {
    const state = createGame({cause: 'flare', seed: 731})
    const home = state.planets[0]
    const farm = home.buildings.find(({kind}) => kind === 'farm')!
    const onSelect = vi.fn()
    render(() => <SNavigation state={state} onSelect={onSelect} />)
    fireEvent.click(screen.getByRole('button', {name: view}))
    const facilities = within(screen.getByRole('region', {name: '설비'}))
    fireEvent.click(facilities.getByRole('button', {name: '식량 생산 시설 1'}))
    expect(vi.mocked(SChart).mock.calls.at(-1)?.[0]).toMatchObject({
      facility: farm.id,
      facilityToLocate: {id: farm.id},
      selection: home.id,
      view: 'colony',
    })
    expect(onSelect).toHaveBeenLastCalledWith(home.id, farm.id)
    expect(screen.getByRole('heading', {name: '식량 생산 시설 1'})).toBeVisible()
    fireEvent.click(screen.getByRole('button', {name: '개요'}))
    expect(vi.mocked(SChart).mock.calls.at(-1)?.[0].facility).toBeUndefined()
    expect(onSelect).toHaveBeenLastCalledWith(home.id)
  })

  it('should list all owned bases by type and reveal a remote colony in its system', () => {
    const {colony, outpost, remote, state} = colonyGame()
    const onSelect = vi.fn()
    render(() => <SNavigation state={state} onSelect={onSelect} />)
    const tabs = within(screen.getByRole('navigation', {name: '보기 선택'}))
    expect(
      tabs
        .getAllByRole('button')
        .slice(0, 3)
        .map((tab) => tab.textContent),
    ).toEqual(['성도', '항성계', '거점'])
    fireEvent.click(tabs.getByRole('button', {name: '거점'}))
    const selector = screen.getByRole('combobox', {name: '거점'})
    expect(selector).toHaveTextContent(colony.name)
    fireEvent.keyDown(selector, {key: 'ArrowDown'})
    expect(screen.getAllByRole('option')).toHaveLength(4)
    expect(screen.getByRole('option', {name: `${outpost.name} · 준식민지`})).toBeVisible()
    expect(screen.getByRole('option', {name: `${state.shipName} · 모함`})).toBeVisible()
    fireEvent.click(screen.getByRole('option', {name: `${remote.name} · 식민지`}))
    expect(vi.mocked(SChart).mock.calls.at(-1)?.[0]).toMatchObject({
      selection: remote.id,
      system: colony.system,
      view: 'colony',
    })
    expect(screen.getByRole('heading', {name: remote.name})).toBeVisible()
    expect(onSelect).toHaveBeenLastCalledWith(remote.id)
    fireEvent.click(screen.getByRole('button', {name: '항성계에서 보기'}))
    expect(vi.mocked(SChart).mock.calls.at(-1)?.[0]).toMatchObject({
      focus: {system: remote.system, target: remote.id},
      selection: remote.id,
      system: remote.system,
      view: 'system',
    })
  })

  it('should open a restored journey at the fleet planet rather than the home planet or first orbit', () => {
    const state = copyGame(createGame({cause: 'flare', seed: 731}))
    const system = populatedSystem(state)
    discoverSystem(state, system, 3)
    const planet = state.planets.filter((entry) => entry.system === system).at(-1)!
    state.location = {kind: 'orbit', planet: planet.id, system: planet.system}
    render(() => <SNavigation state={state} onSelect={vi.fn()} />)
    expect(vi.mocked(SChart).mock.calls.at(-1)?.[0]).toMatchObject({
      selection: planet.id,
      system: planet.system,
      view: 'system',
    })
  })
  it('should keep the command target in sync when changing between ship and system views', () => {
    const initial = createGame({cause: 'flare', seed: 731})
    const state = {...initial, mothership: {kind: 'ready' as const}}
    const onSelect = vi.fn()
    render(() => <SNavigation state={state} onSelect={onSelect} />)
    fireEvent.click(screen.getByRole('button', {hidden: true, name: '거점'}))
    chooseSelect(screen.getByRole('combobox', {name: '거점'}), 'mothership')
    expect(onSelect).toHaveBeenLastCalledWith('mothership')
    fireEvent.click(screen.getByRole('button', {hidden: true, name: '항성계'}))
    expect(onSelect).toHaveBeenLastCalledWith(state.origin.planet)
  })

  it('should preserve system focus through both kinds of detail and refocus after a galaxy selection', () => {
    const {state} = colonyGame()
    render(() => <SNavigation state={state} onSelect={vi.fn()} />)
    const chart = () => vi.mocked(SChart).mock.calls.at(-1)![0]
    const initial = chart().focus
    fireEvent.click(screen.getByRole('button', {name: '거점'}))
    expect(chart().view).toBe('colony')
    expect(chart().focus).toBe(initial)
    chooseSelect(screen.getByRole('combobox', {name: '거점'}), 'mothership')
    expect(chart().view).toBe('ship')
    expect(chart().focus).toBe(initial)
    fireEvent.click(screen.getByRole('button', {name: '항성계'}))
    expect(chart().focus).toBe(initial)
    fireEvent.click(screen.getByRole('button', {name: '성도'}))
    fireEvent.click(screen.getByRole('button', {name: '원격 별 선택'}))
    fireEvent.click(screen.getByRole('button', {name: '항성계'}))
    expect(chart().focus).toMatchObject({system: 's-10', view: 'system'})
    expect(chart().focus.revision).toBeGreaterThan(initial.revision)
  })
  it('should focus a requested resource origin and select the planet without moving the fleet', () => {
    const state = copyGame(createGame({cause: 'flare', seed: 731}))
    const system = populatedSystem(state)
    discoverSystem(state, system, 3)
    const planet = state.planets.find((entry) => entry.system === system)!
    const [target, setTarget] = createSignal<{id: string; revision: number}>()
    const onSelect = vi.fn()
    render(() => <SNavigation state={state} onSelect={onSelect} target={target()} />)
    expect(onSelect).not.toHaveBeenCalled()
    setTarget({id: planet.id, revision: 1})
    flush()
    expect(vi.mocked(SChart).mock.calls.at(-1)?.[0]).toMatchObject({
      focus: {system: planet.system, view: 'system'},
      selection: planet.id,
      system: planet.system,
      view: 'system',
    })
    expect(onSelect).toHaveBeenLastCalledWith(planet.id)
    expect(state.location).toMatchObject({system: state.origin.system})
  })
  it('should inspect a clicked distant star and select its command target without displaying a name list', () => {
    const onSelect = vi.fn()
    const state = createGame({cause: 'flare', seed: 731})
    render(() => <SNavigation state={state} onSelect={onSelect} />)
    fireEvent.click(
      within(screen.getByRole('navigation', {hidden: true, name: '보기 선택'})).getByRole(
        'button',
        {
          name: '성도',
        },
      ),
    )
    fireEvent.click(screen.getByRole('button', {hidden: true, name: '원격 별 선택'}))
    expect(
      screen.getByRole('heading', {
        hidden: true,
        name: galaxyCatalog(state).byId.get('s-10')!.name,
      }),
    ).toBeVisible()
    expect(
      screen.queryByRole('button', {hidden: true, name: '대상 페이지 다음'}),
    ).not.toBeInTheDocument()
    expect(onSelect).toHaveBeenLastCalledWith('s-10')
  })

  it('should use the zoomed system as a command destination without changing the actual fleet location', () => {
    const state = createGame({cause: 'flare', seed: 731})
    const onSelect = vi.fn()
    render(() => <SNavigation state={state} onSelect={onSelect} />)
    fireEvent.click(
      within(screen.getByRole('navigation', {hidden: true, name: '보기 선택'})).getByRole(
        'button',
        {
          name: '성도',
        },
      ),
    )
    fireEvent.click(screen.getByRole('button', {hidden: true, name: '원격 항성계 확대'}))
    expect(onSelect).toHaveBeenLastCalledWith('s-10')
    expect(
      screen.getByRole('heading', {
        hidden: true,
        name: galaxyCatalog(state).byId.get('s-10')!.name,
      }),
    ).toBeVisible()
    expect(state.location).toMatchObject({system: state.origin.system})
    expect(state.stars).toHaveLength(1)
  })
  it('should initially select the actual origin in the galaxy instead of inventing a destination', () => {
    const state = createGame({cause: 'flare', seed: 731})
    const onSelect = vi.fn()
    render(() => <SNavigation state={state} onSelect={onSelect} />)
    fireEvent.click(
      within(screen.getByRole('navigation', {hidden: true, name: '보기 선택'})).getByRole(
        'button',
        {
          name: '성도',
        },
      ),
    )
    const home = galaxyCatalog(state).byId.get(state.origin.system)!
    expect(screen.getByRole('heading', {hidden: true, name: home.name})).toBeVisible()
    expect(vi.mocked(SChart).mock.calls.at(-1)?.[0].focus).toMatchObject({
      system: home.id,
      view: 'galaxy',
    })
    expect(onSelect).toHaveBeenLastCalledWith(home.id)
  })
})

describe('colony navigation', () => {
  it('should open an unsettled planet temporarily and preserve the owned base list and map focus', () => {
    const {colony, outpost, remote, state} = colonyGame()
    const unsettled = state.planets.find(
      (planet) => planet.system === colony.system && !planet.colony && planet.belt === undefined,
    )!
    vi.mocked(SChart).mockImplementation((props) => (
      <>
        <button onDblClick={() => props.onOpen?.(unsettled.id)}>{unsettled.name}</button>
        <button onDblClick={() => props.onOpen?.(outpost.id)}>{outpost.name}</button>
      </>
    ))
    const onSelect = vi.fn()
    render(() => <SNavigation state={state} onSelect={onSelect} />)
    const chart = () => vi.mocked(SChart).mock.calls.at(-1)![0]
    const initialFocus = chart().focus
    fireEvent.dblClick(screen.getByRole('button', {name: unsettled.name}))
    expect(screen.getByRole('button', {name: '거점'})).toHaveAttribute('aria-pressed', 'true')
    expect(chart()).toMatchObject({selection: unsettled.id, view: 'colony'})
    expect(onSelect).toHaveBeenLastCalledWith(unsettled.id)
    const selector = screen.getByRole('combobox', {name: '거점'})
    fireEvent.keyDown(selector, {key: 'ArrowDown'})
    expect(screen.getAllByRole('option')).toHaveLength(4)
    expect(screen.queryByRole('option', {name: new RegExp(unsettled.name, 'u')})).toBeNull()
    fireEvent.keyDown(selector, {key: 'Escape'})
    fireEvent.click(screen.getByRole('button', {name: '항성계에서 보기'}))
    expect(screen.getByRole('button', {name: '항성계'})).toHaveAttribute('aria-pressed', 'true')
    expect(chart()).toMatchObject({selection: unsettled.id, view: 'system'})
    expect(chart().focus).toBe(initialFocus)
    fireEvent.dblClick(screen.getByRole('button', {name: outpost.name}))
    expect(screen.getByRole('button', {name: '거점'})).toHaveAttribute('aria-pressed', 'true')
    const ownedSelector = screen.getByRole('combobox', {name: '거점'})
    expect(ownedSelector).toHaveTextContent(outpost.name)
    expect(onSelect).toHaveBeenLastCalledWith(outpost.id)
    chooseSelect(ownedSelector, remote.id)
    expect(vi.mocked(SChart).mock.calls.at(-1)?.[0]).toMatchObject({
      selection: remote.id,
      view: 'colony',
    })
    expect(onSelect).toHaveBeenLastCalledWith(remote.id)
  })

  it('should open a single outpost without a dropdown and provide its system link', () => {
    const initial = createGame({cause: 'flare', seed: 731})
    const state = {
      ...initial,
      planets: initial.planets.map((planet) => ({
        ...planet,
        buildings: planet.buildings.filter(({kind}) => kind !== 'shipyard'),
        orbitalStation: undefined,
      })),
    }
    const planet = state.planets.find((entry) => entry.id === state.origin.planet)!
    render(() => <SNavigation state={state} onSelect={vi.fn()} />)
    const tab = screen.getByRole('button', {name: '거점'})
    fireEvent.click(tab)
    expect(tab).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('heading', {name: planet.name})).toBeVisible()
    expect(screen.queryByRole('combobox', {name: '거점'})).not.toBeInTheDocument()
    expect(screen.getByRole('button', {name: '항성계에서 보기'})).toBeEnabled()
  })

  it('should disable the bases tab when every planet is unsettled and the mothership is unbuilt', () => {
    const initial = createGame({cause: 'flare', seed: 731})
    const state = {
      ...initial,
      planets: initial.planets.map((planet) => ({...planet, colony: false})),
    }
    render(() => <SNavigation state={state} onSelect={vi.fn()} />)
    expect(screen.getByRole('button', {name: '거점'})).toBeDisabled()
  })

  it('should keep an outpost selected and switch to a ship if the outpost is lost', () => {
    const [state, setState] = createSignal(createSettlement(200))
    render(() => <SNavigation state={state()} onSelect={vi.fn()} />)
    const tab = screen.getByRole('button', {name: '거점'})
    fireEvent.click(tab)
    expect(tab).toHaveAttribute('aria-pressed', 'true')
    setState((current) => ({
      ...current,
      planets: current.planets.map((planet) =>
        planet.id === 'talassa' ? {...planet, habitat: 0.8} : planet,
      ),
    }))
    flush()
    expect(tab).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByText('준식민지', {exact: true})).toBeVisible()
    setState((current) => ({
      ...current,
      planets: current.planets.map((planet) => ({...planet, colony: false})),
    }))
    flush()
    expect(tab).toHaveAttribute('aria-pressed', 'true')
    expect(vi.mocked(SChart).mock.calls.at(-1)?.[0].view).toBe('ship')
  })
})

describe('deployed ship navigation', () => {
  it('should inspect a hovered ship without changing selection, then select it for commands on click', () => {
    vi.mocked(SChart).mockImplementation((props) => (
      <button
        onMouseOver={() => props.onHover?.('scout-1')}
        onMouseOut={() => props.onHover?.(null)}
        onClick={() => props.onSelect('scout-1')}
      >
        탐사선 표시
      </button>
    ))
    const state = deployedGame()
    const onSelect = vi.fn()
    render(() => <SNavigation state={state} onSelect={onSelect} />)
    const marker = screen.getByRole('button', {hidden: true, name: '탐사선 표시'})
    fireEvent.mouseOver(marker)
    expect(screen.getByRole('heading', {hidden: true, name: '탐사선 01'})).toBeVisible()
    expect(onSelect).not.toHaveBeenCalled()
    fireEvent.mouseOut(marker)
    expect(
      screen.getByRole('heading', {
        hidden: true,
        name: state.planets.find((planet) => planet.id === state.origin.planet)!.name,
      }),
    ).toBeVisible()
    fireEvent.click(marker)
    expect(vi.mocked(SChart).mock.calls.at(-1)?.[0].selection).toBe('scout-1')
    expect(onSelect).toHaveBeenLastCalledWith('scout-1')
    expect(screen.getByRole('heading', {hidden: true, name: '탐사선 01'})).toBeVisible()
  })
})

describe('named mothership navigation', () => {
  it('should reveal the selected remote mothership from the full fleet list', () => {
    const initial = selfSupportingFleet()
    const [second, ...fleet] = initial.fleet!
    const state = {
      ...initial,
      fleet: [
        {...second, location: {kind: 'orbit' as const, planet: 's-10-1', system: 's-10'}},
        ...fleet,
      ],
    }
    const onSelect = vi.fn()
    render(() => <SNavigation state={state} onSelect={onSelect} />)
    fireEvent.click(screen.getByRole('button', {name: '거점'}))
    chooseSelect(screen.getByRole('combobox', {name: '거점'}), second.shipId)
    expect(vi.mocked(SChart).mock.calls.at(-1)?.[0].system).toBe(initial.origin.system)
    fireEvent.click(screen.getByRole('button', {name: '항성계에서 보기'}))
    expect(vi.mocked(SChart).mock.calls.at(-1)?.[0]).toMatchObject({
      focus: {system: 's-10', target: second.shipId},
      selection: second.shipId,
      system: 's-10',
      view: 'system',
    })
    expect(onSelect).toHaveBeenLastCalledWith(second.shipId)
  })

  it('should keep the browsed system when inspecting another ship and follow its later travel', () => {
    const initial = selfSupportingFleet()
    const [second, ...fleet] = initial.fleet!
    const [state, setState] = createSignal({
      ...initial,
      fleet: [
        {...second, location: {kind: 'orbit' as const, planet: 's-10-1', system: 's-10'}},
        ...fleet,
      ],
    })
    render(() => <SNavigation state={state()} onSelect={vi.fn()} />)
    const chart = () => vi.mocked(SChart).mock.calls.at(-1)![0]
    const focus = chart().focus
    fireEvent.click(screen.getByRole('button', {name: '거점'}))
    chooseSelect(screen.getByRole('combobox', {name: '거점'}), second.shipId)
    fireEvent.click(screen.getByRole('button', {name: '항성계'}))
    expect(chart()).toMatchObject({system: initial.origin.system, view: 'system'})
    expect(chart().focus).toBe(focus)
    setState((current) => ({
      ...current,
      fleet: [
        {...current.fleet[0], location: {kind: 'orbit', planet: 's-11-1', system: 's-11'}},
        ...fleet,
      ],
    }))
    flush()
    expect(chart()).toMatchObject({focus: {system: 's-11'}, system: 's-11'})
  })

  it('should select a mothership on click and open that specific ship on double click', () => {
    vi.mocked(SChart).mockImplementation((props) => (
      <>
        <button onClick={() => props.onSelect('mothership')}>모함 선택</button>
        <button onClick={() => props.onOpen?.('mothership')}>모함 더블 클릭</button>
      </>
    ))
    const state = deployedGame()
    const onSelect = vi.fn()
    render(() => <SNavigation state={state} onSelect={onSelect} />)
    fireEvent.click(screen.getByRole('button', {hidden: true, name: '모함 선택'}))
    expect(screen.getByRole('heading', {hidden: true, name: state.shipName})).toBeVisible()
    expect(vi.mocked(SChart).mock.calls.at(-1)?.[0].view).toBe('system')
    expect(onSelect).toHaveBeenLastCalledWith('mothership')
    fireEvent.click(screen.getByRole('button', {hidden: true, name: '모함 더블 클릭'}))
    expect(vi.mocked(SChart).mock.calls.at(-1)?.[0].view).toBe('ship')
    const selector = screen.getByRole('combobox', {hidden: true, name: '거점'})
    expect(selector).toHaveTextContent(state.shipName!)
    expect(screen.getByRole('navigation', {hidden: true, name: '보기 선택'})).not.toContainElement(
      selector,
    )
    expect(screen.getByRole('group', {hidden: true, name: '거점'})).toContainElement(selector)
  })
})
