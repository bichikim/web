/** @vitest-environment jsdom */
import {chooseSelect} from './select'
import '@testing-library/jest-dom/vitest'
import {deployedGame} from '../../game/__tests__/fixtures/crafts'
import {fireEvent, render, screen, within} from '@solidjs/testing-library'
import {createReadyGame} from '../../game/__tests__/fixtures/departure'
import {createSignal, flush} from 'solid-js'
import {describe, expect, it, vi} from 'vitest'
import {createGame} from '../../game/create'
import {SCommand} from '../SCommand'
import {executeOrder} from '../../game/orders'
import {MODULES} from '../../game/catalog'
import {MOTHERSHIP_BUILD} from '../../game/departure'
const initial = createGame({cause: 'flare', seed: 731})
const ready = {...createReadyGame({cause: 'flare', seed: 731}), energy: 100}

describe('SCommand', () => {
  it('should prefill the colony and the facility before starting a command', () => {
    const home = initial.planets[0]
    const farm = home.buildings.find(({kind}) => kind === 'farm')!
    const [selectedFacility, setSelectedFacility] = createSignal<string | undefined>(farm.id)
    render(() => (
      <SCommand
        terminal
        state={initial}
        selection={home.id}
        selectionPart={selectedFacility()}
        onQueue={vi.fn()}
      />
    ))
    expect(screen.getByRole('button', {name: `${home.name} 삭제`})).toBeVisible()
    expect(screen.getByRole('button', {name: '식량 생산 시설 1 삭제'})).toBeVisible()
    expect(screen.getByRole('combobox', {name: '명령'})).not.toHaveFocus()
    fireEvent.focus(screen.getByRole('combobox', {name: '명령'}))
    flush()
    expect(screen.queryByRole('option', {name: '시설 인원 배치'})).not.toBeInTheDocument()
    expect(screen.queryByRole('option', {name: '시설 인원 회수'})).not.toBeInTheDocument()
    expect(screen.getByRole('option', {name: '설비 관리'})).toBeVisible()
    expect(screen.queryByRole('option', {name: '연구 시작·변경'})).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('option', {name: '설비 관리'}))
    expect(screen.getByRole('combobox', {name: '변경'})).toBeVisible()
    setSelectedFacility(undefined)
    flush()
    expect(screen.getByRole('button', {name: `${home.name} 삭제`})).toBeVisible()
    expect(screen.queryByRole('button', {name: '식량 생산 시설 1 삭제'})).not.toBeInTheDocument()
    expect(screen.getByRole('combobox', {name: '설비'})).toBeVisible()
  })
  it('should prefill the selected mothership and its module', () => {
    render(() => (
      <SCommand terminal state={ready} selection="ship" selectionPart="reactor" onQueue={vi.fn()} />
    ))
    expect(screen.getByRole('button', {name: `${ready.shipName} 삭제`})).toBeVisible()
    expect(screen.getByRole('button', {name: `${MODULES.reactor.name} 삭제`})).toBeVisible()
    expect(screen.getByRole('combobox', {name: '명령'})).not.toHaveFocus()
  })
  it('should allow reserving another mothership when the engine permits additional construction', () => {
    const [home, ...others] = ready.planets
    const state = {
      ...ready,
      planets: [{...home, warehouse: {...home.warehouse, ...MOTHERSHIP_BUILD.cost}}, ...others],
    }
    const station = `station:${state.origin.planet}`
    expect(executeOrder(state, {planet: station, type: 'mothership'}, 'preview').ok).toBe(true)
    const onQueue = vi.fn()
    render(() => (
      <SCommand state={state} selection={station} initialAction="mothership" onQueue={onQueue} />
    ))
    expect(screen.getByText('금속 80 · 합금 24 · 소모품 8', {exact: true})).toBeVisible()
    const submit = screen.getByRole('button', {name: /명령 시작/u})
    expect(submit).toBeEnabled()
    fireEvent.click(submit)
    expect(onQueue).toHaveBeenCalledWith({
      planet: station,
      type: 'mothership',
    })
  })
  it('should offer ship and star groups once built and accept the ship before its action', () => {
    render(() => <SCommand terminal state={ready} selection="" onQueue={vi.fn()} />)
    screen.getByRole('combobox', {name: '명령'}).focus()
    flush()
    expect(screen.getByRole('group', {name: '행성'})).toBeInTheDocument()
    expect(screen.getByRole('group', {name: '항성'})).toBeInTheDocument()
    fireEvent.click(
      within(screen.getByRole('group', {name: '모함'})).getByRole('option', {name: ready.shipName}),
    )
    expect(screen.getByRole('button', {name: `${ready.shipName} 삭제`})).toBeInTheDocument()
    expect(screen.getByRole('option', {name: '모함 모듈 설치·증축'})).toBeInTheDocument()
    expect(screen.queryByRole('option', {name: '시설 건설'})).not.toBeInTheDocument()
    expect(screen.queryByRole('option', {name: '출생 정책'})).not.toBeInTheDocument()
    expect(screen.queryByRole('option', {name: '전력 공급 우선순위'})).not.toBeInTheDocument()
  })
  it('should narrow the next actions to star operations when selecting a star first', () => {
    render(() => <SCommand terminal state={ready} selection="" onQueue={vi.fn()} />)
    fireEvent.focus(screen.getByRole('combobox', {name: '명령'}))
    flush()
    fireEvent.click(within(screen.getByRole('group', {name: '항성'})).getAllByRole('option')[0])
    const options = screen.getAllByRole('option')
    expect(options.length).toBeGreaterThan(0)
    expect(
      options.every((option) =>
        ['워프 경로 확보', '다른 항성계로 워프', '항성계 분석'].includes(option.textContent!),
      ),
    ).toBe(true)
  })
  it('should open grouped commands on focus and allow choosing a planet first', () => {
    render(() => <SCommand terminal state={initial} selection="" onQueue={vi.fn()} />)
    const input = screen.getByRole('combobox', {name: '명령'})
    expect(input).not.toHaveFocus()
    expect(screen.queryByRole('listbox')).not.toBeInTheDocument()
    input.focus()
    flush()
    expect(screen.getByRole('group', {name: '명령'})).toBeInTheDocument()
    expect(screen.getByRole('group', {name: '행성'})).toBeInTheDocument()
    const home = initial.planets.find((planet) => planet.id === initial.origin.planet)!
    fireEvent.input(input, {target: {value: home.name}})
    fireEvent.keyDown(input, {key: 'Enter'})
    expect(screen.getByRole('button', {name: `${home.name} 삭제`})).toBeInTheDocument()
    expect(screen.getByRole('option', {name: '시설 건설'})).toBeInTheDocument()
    expect(screen.queryByRole('option', {name: '모함 모듈 설치·증축'})).not.toBeInTheDocument()
    fireEvent.input(input, {target: {value: '설비 관리'}})
    fireEvent.keyDown(input, {key: 'Enter'})
    expect(screen.getByRole('combobox', {name: '설비'})).toBeInTheDocument()
    expect(screen.queryByRole('option', {name: home.name})).not.toBeInTheDocument()
  })
  it('should not complete mothership construction or suggest its planet while construction is already underway', () => {
    const started = executeOrder(initial, {type: 'mothership'})
    if (!started.ok) {
      throw new Error(started.reason)
    }
    render(() => <SCommand terminal state={started.state} selection="" onQueue={vi.fn()} />)
    const input = screen.getByRole('combobox', {name: '명령'})
    fireEvent.input(input, {target: {value: '모함 건조'}})
    expect(screen.queryByRole('option', {name: '모함 건조'})).not.toBeInTheDocument()
    expect(screen.queryByRole('option', {name: initial.planets[0].name})).not.toBeInTheDocument()
    fireEvent.keyDown(input, {key: 'Enter'})
    expect(screen.queryByRole('button', {name: '모함 건조'})).not.toBeInTheDocument()
    expect(screen.queryByRole('option', {name: '건설 인원 배정'})).not.toBeInTheDocument()
    expect(screen.getByRole('button', {name: /명령 시작/u})).toBeDisabled()
  })
  it('should show the selected command energy beside reservation only after completing terminal blocks', () => {
    render(() => (
      <SCommand
        terminal
        state={initial}
        selection={`station:${initial.origin.planet}`}
        onQueue={vi.fn()}
      />
    ))
    expect(screen.queryByRole('status', {name: '필요 에너지'})).not.toBeInTheDocument()
    const input = screen.getByRole('combobox', {name: '명령'})
    fireEvent.input(input, {target: {value: '모함 건조'}})
    fireEvent.keyDown(input, {key: 'Enter'})
    const energy = screen.getByRole('status', {name: '필요 에너지'})
    expect(energy).toHaveTextContent('에너지 0.133/일')
    expect(energy.nextElementSibling).toBe(screen.getByRole('button', {name: /명령 시작/u}))
    fireEvent.click(screen.getByRole('button', {name: '모함 건조 삭제'}))
    expect(screen.queryByRole('status', {name: '필요 에너지'})).not.toBeInTheDocument()
  })

  it('should offer only available facility sites when choosing or editing a construction target', () => {
    render(() => <SCommand terminal state={initial} selection="" onQueue={vi.fn()} />)
    fireEvent.input(screen.getByRole('combobox', {name: '명령'}), {
      target: {value: '시설 건설'},
    })
    fireEvent.keyDown(screen.getByRole('combobox', {name: '명령'}), {key: 'Enter'})
    const home = initial.planets.find((planet) => planet.id === initial.origin.planet)!
    expect(screen.getAllByRole('option')).toHaveLength(2)
    fireEvent.click(screen.getByRole('option', {name: home.name}))
    fireEvent.click(screen.getByRole('button', {name: home.name}))
    expect(screen.getAllByRole('option')).toHaveLength(2)
    expect(screen.getByRole('option', {name: home.name})).toBeInTheDocument()
    expect(screen.getByRole('option', {name: `${home.name} · 우주정거장`})).toBeInTheDocument()
  })

  it('should preserve blocks but prevent a completed command from running on an incompatible planet', () => {
    const [selection, setSelection] = createSignal('')
    const onQueue = vi.fn()
    render(() => <SCommand terminal state={initial} selection={selection()} onQueue={onQueue} />)
    const first = initial.planets[0]
    const second = initial.planets[1]
    setSelection(first.id)
    flush()
    expect(screen.getByRole('button', {name: first.name})).toBeInTheDocument()
    screen.getByRole('combobox', {name: '명령'}).focus()
    flush()
    fireEvent.click(screen.getByRole('option', {name: '시설 건설'}))
    fireEvent.click(screen.getByRole('option', {name: '식량 생산 시설'}))
    setSelection(second.id)
    flush()
    expect(screen.getByRole('button', {name: second.name})).toBeInTheDocument()
    expect(screen.getByRole('button', {name: '시설 건설'})).toBeInTheDocument()
    expect(screen.getByRole('button', {name: '식량 생산 시설'})).toBeInTheDocument()
    expect(screen.getByRole('button', {name: /명령 시작/u})).toBeDisabled()
    expect(screen.queryByRole('option', {name: '시설 건설'})).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', {name: /명령 시작/u}))
    expect(onQueue).not.toHaveBeenCalled()
  })
  it('should require an explicit orbital station for a mothership construction command', () => {
    const onQueue = vi.fn()
    render(() => <SCommand terminal state={initial} selection="" onQueue={onQueue} />)
    fireEvent.input(screen.getByRole('combobox', {name: '명령'}), {target: {value: '모함'}})
    fireEvent.keyDown(screen.getByRole('combobox', {name: '명령'}), {key: 'Enter'})
    expect(screen.getByRole('button', {name: /명령 시작/u})).toBeDisabled()
    fireEvent.click(screen.getByRole('option', {name: `${initial.planets[0].name} · 우주정거장`}))
    expect(
      screen.getByRole('button', {name: `${initial.planets[0].name} · 우주정거장`}),
    ).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', {name: /명령 시작/u}))
    expect(onQueue).toHaveBeenCalledWith({
      planet: `station:${initial.origin.planet}`,
      type: 'mothership',
    })
  })
  it('should queue the same research order through terminal completion while leaving the turn untouched', () => {
    const onQueue = vi.fn()
    const state = createGame({cause: 'flare', seed: 731})
    render(() => (
      <SCommand terminal state={state} selection={state.origin.planet} onQueue={onQueue} />
    ))
    const input = screen.getByRole('combobox', {name: '명령'})
    fireEvent.input(input, {target: {value: '연구 시작'}})
    fireEvent.keyDown(input, {key: 'Enter'})
    fireEvent.click(screen.getByRole('option', {name: '항법 효율화'}))
    fireEvent.click(screen.getByRole('button', {name: /명령 시작/u}))
    expect(onQueue).toHaveBeenLastCalledWith({research: 'navigation', type: 'research'})
    expect(state.turn).toBe(1)
    expect(state.orders).toEqual([])
  })
  it('should reserve a UI action for the selected planet without showing a global command or target selector', () => {
    const onQueue = vi.fn()
    const state = createGame({cause: 'flare', seed: 731})
    render(() => (
      <SCommand
        state={state}
        selection={state.origin.planet}
        initialAction="facility"
        onQueue={onQueue}
      />
    ))
    expect(screen.queryByRole('combobox', {name: '명령'})).not.toBeInTheDocument()
    expect(screen.queryByRole('combobox', {name: '대상'})).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', {name: /명령 시작/u}))
    expect(onQueue).toHaveBeenCalledWith({
      facility: 'farm',
      planet: state.origin.planet,
      type: 'facility',
    })
    expect(state.turn).toBe(1)
  })
  it('should display the actual initial action and submit the action shown after field changes', () => {
    const onQueue = vi.fn()
    const state = createGame({cause: 'flare', seed: 731})
    render(() => <SCommand state={state} selection={state.origin.planet} onQueue={onQueue} />)
    expect(screen.getByRole('combobox', {name: '명령'})).toHaveValue('mothership')
    chooseSelect(screen.getByRole('combobox', {name: '명령'}), 'research')
    expect(screen.getByRole('combobox', {name: '명령'})).toHaveValue('research')
    expect(screen.getByRole('combobox', {name: '기술'})).toHaveValue('navigation')
    fireEvent.click(screen.getByRole('button', {name: /명령 시작/u}))
    expect(onQueue).toHaveBeenLastCalledWith({research: 'navigation', type: 'research'})
  })
})

describe('deployed craft command selection', () => {
  it('should insert a clicked ship once and reserve a return order for that exact ship', () => {
    const state = deployedGame()
    const onQueue = vi.fn()
    render(() => (
      <SCommand
        state={state}
        selection="scout-1"
        selectionRevision={1}
        onQueue={onQueue}
        terminal
      />
    ))
    const token = screen.getByRole('button', {name: '탐사선 01'})
    expect(token).toBeVisible()
    fireEvent.focus(screen.getByRole('combobox', {name: '명령'}))
    flush()
    expect(screen.getAllByRole('option').map((option) => option.textContent)).toEqual([
      '함선 남기기',
      '함선 귀환',
    ])
    fireEvent.click(screen.getByRole('option', {name: '함선 귀환'}))
    expect(screen.getAllByRole('button', {name: '탐사선 01'})).toHaveLength(1)
    fireEvent.click(screen.getByRole('button', {name: /명령 시작/u}))
    expect(onQueue).toHaveBeenCalledWith({craft: 'scout-1', type: 'return'})
  })
})
