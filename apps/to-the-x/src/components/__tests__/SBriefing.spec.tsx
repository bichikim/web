/** @vitest-environment jsdom */
import {chooseSelect} from './select'
import '@testing-library/jest-dom/vitest'
import {fireEvent, render, screen, within} from '@solidjs/testing-library'
import {describe, expect, it, vi} from 'vitest'
import {SBriefing} from '../SBriefing'

describe('SBriefing', () => {
  it('should default to random morphology and pass the chosen shape and seed when starting', () => {
    const onStart = vi.fn()
    render(() => <SBriefing onStart={onStart} />)
    const shape = screen.getByRole('combobox', {hidden: true, name: '은하 형태'})
    expect(shape).toHaveValue('random')
    const pace = within(screen.getByRole('group', {name: '게임 1일'}))
    expect(pace.getByRole('button', {name: '1분'})).toHaveAttribute('aria-pressed', 'true')
    fireEvent.click(pace.getByRole('button', {name: '10분'}))
    expect(screen.getByRole('combobox', {hidden: true, name: '항성계 구성'})).toHaveValue('random')
    fireEvent.input(screen.getByRole('spinbutton', {hidden: true, name: '세계 시드'}), {
      target: {value: '731'},
    })
    chooseSelect(shape, 'barred')
    fireEvent.click(screen.getByRole('button', {hidden: true, name: /여정 시작/u}))
    expect(onStart).toHaveBeenCalledWith({
      cause: 'flare',
      dayMinutes: 10,
      developmentSpeed: false,
      galaxy: 'barred',
      seed: 731,
      startSystem: 'random',
    })
  })
  it('should offer only random, single and shared-centre binary starts', () => {
    render(() => <SBriefing onStart={vi.fn()} />)
    fireEvent.keyDown(screen.getByRole('combobox', {hidden: true, name: '항성계 구성'}), {
      key: 'ArrowDown',
    })
    const menu = screen.getByRole('listbox', {name: '항성계 구성'})
    expect(
      within(menu)
        .getAllByRole('option')
        .map((item) => item.textContent),
    ).toEqual(['랜덤', '단일성', '쌍성', '삼중성'])
  })
  it.each(['single', 'close-binary', 'triple'])(
    'should pass the chosen %s home-system configuration when starting',
    (choice) => {
      const onStart = vi.fn()
      render(() => <SBriefing onStart={onStart} />)
      fireEvent.input(screen.getByRole('spinbutton', {hidden: true, name: '세계 시드'}), {
        target: {value: '731'},
      })
      chooseSelect(screen.getByRole('combobox', {hidden: true, name: '항성계 구성'}), choice)
      fireEvent.click(screen.getByRole('button', {hidden: true, name: /여정 시작/u}))
      expect(onStart).toHaveBeenCalledWith({
        cause: 'flare',
        dayMinutes: 1,
        developmentSpeed: false,
        galaxy: 'random',
        seed: 731,
        startSystem: choice,
      })
    },
  )
})
