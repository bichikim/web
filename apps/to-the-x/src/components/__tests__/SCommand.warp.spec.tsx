/** @vitest-environment jsdom */
import {chooseSelect} from './select'
import '@testing-library/jest-dom/vitest'
import {fireEvent, render, screen} from '@solidjs/testing-library'
import {createSignal, flush} from 'solid-js'
import {describe, expect, it, vi} from 'vitest'
import {createGame} from '../../game/create'
import {galaxyCatalog} from '../../game/generation/galaxy'
import {warpReach} from '../../game/warp-reach'
import {BALANCE} from '../../game/balance'
import type {CommandField, CommandOption} from '../command'
import {SCommand} from '../SCommand'

const options = vi.hoisted(() => [] as CommandOption[])
// Destination enumeration has its own tests; this target exercises the form's range-dependent state.
vi.mock('../command', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../command')>()),
  commandFields: (): readonly CommandField[] => [
    {
      key: 'action',
      label: '명령',
      options: [
        {label: '경로 확보', value: 'route'},
        {label: '워프', value: 'warp'},
      ],
    },
    {key: 'target', label: '대상', options},
  ],
  targetOptions: () => options,
}))

const initial = createGame({cause: 'flare', seed: 731})
describe('SCommand warp', () => {
  it('should keep distant stars selectable while blocking both normal and forced warp submissions', () => {
    const state = {
      ...initial,
      disabled: [],
      energy: BALANCE.warpStartEnergy,
      hull: 100,
      modules: {...initial.modules, warp: 1},
      mothership: {kind: 'ready' as const},
      population: 60,
      professions: {crew: 30, researcher: 0, worker: 0},
    }
    const catalog = galaxyCatalog(state)
    const far = catalog.systems.find(
      (marker) => !warpReach(state, marker.id).reachable && marker.id !== state.origin.system,
    )!
    const near = catalog.systems.find(
      (marker) => marker.id !== state.origin.system && warpReach(state, marker.id).reachable,
    )!
    options.push({label: far.name, value: far.id}, {label: near.name, value: near.id})
    const [selection, setSelection] = createSignal(far.id)
    const [charge, setCharge] = createSignal(0)
    const onQueue = vi.fn()
    render(() => (
      <SCommand state={{...state, energy: charge()}} selection={selection()} onQueue={onQueue} />
    ))
    chooseSelect(screen.getByRole('combobox', {name: '명령'}), 'warp')
    expect(screen.getByRole('combobox', {name: '대상'})).toHaveValue(far.id)
    const submit = screen.getByRole('button', {name: /명령 시작/u})
    expect(submit).toBeDisabled()
    expect(screen.getByRole('status', {name: ''})).toHaveTextContent('워프 거리 초과')
    fireEvent.click(screen.getByRole('checkbox', {name: '강행 워프'}))
    fireEvent.submit(submit.closest('form')!)
    expect(onQueue).not.toHaveBeenCalled()
    setSelection(near.id)
    flush()
    expect(submit).toBeDisabled()
    expect(screen.getByLabelText('필요 에너지')).toHaveTextContent(
      `에너지 ${BALANCE.warpStartEnergy}`,
    )
    expect(screen.getByLabelText('필요 에너지')).not.toHaveTextContent('/턴')
    setCharge(BALANCE.warpStartEnergy)
    flush()
    expect(submit).toBeEnabled()
    fireEvent.click(submit)
    expect(onQueue).toHaveBeenLastCalledWith({force: true, target: near.id, type: 'warp'})
  })
})
