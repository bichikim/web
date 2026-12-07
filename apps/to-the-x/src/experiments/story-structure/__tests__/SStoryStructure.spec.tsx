/** @vitest-environment jsdom */
import {chooseSelect} from '../../../components/__tests__/select'
import '@testing-library/jest-dom/vitest'
import {fireEvent, render, screen} from '@solidjs/testing-library'
import {afterEach, describe, expect, it, vi} from 'vitest'
import {SStoryStructure} from '../SStoryStructure'
import {randomStructure} from '../random-structure'

afterEach(() => vi.unstubAllGlobals())

describe('SStoryStructure', () => {
  it('should show readable facts and choices before collapsed JSON editors', () => {
    render(() => <SStoryStructure />)
    expect(screen.getByRole('heading', {name: '상황'})).toBeTruthy()
    expect(screen.getByRole('heading', {name: '제약'})).toBeTruthy()
    expect(screen.queryByRole('heading', {name: '배경'})).toBeNull()
    expect(screen.queryByRole('heading', {name: '위험'})).toBeNull()
    expect(screen.getByRole('heading', {name: '선택 A'})).toBeTruthy()
    expect(screen.getByRole('heading', {name: '선택 B'})).toBeTruthy()
    expect(screen.getByRole('textbox', {name: '사건 구조'})).not.toBeVisible()
    expect(screen.getByRole('textbox', {name: 'LLM 입력'})).not.toBeVisible()
  })

  it('should update the actual LLM input when JSON is edited without making any network request', () => {
    const fetch = vi.fn()
    vi.stubGlobal('fetch', fetch)
    render(() => <SStoryStructure />)
    fireEvent.click(screen.getByText('사건 구조', {selector: 'summary'}))
    fireEvent.click(screen.getByText('LLM 입력', {selector: 'summary'}))
    const source = {...randomStructure(7, 'rescue'), situation: '두 신호가 같은 위치에서 수신됐다.'}
    fireEvent.input(screen.getByRole('textbox', {name: '사건 구조'}), {
      target: {value: JSON.stringify(source)},
    })
    const input = screen.getByRole('textbox', {name: 'LLM 입력'}) as HTMLTextAreaElement
    expect(JSON.parse(JSON.parse(input.value)[1].content).structure).toEqual(source)
    expect(screen.getByText(source.situation)).toBeTruthy()
    expect(fetch).not.toHaveBeenCalled()
  })

  it('should clear stale previews on invalid input and restore them after choosing another skeleton', () => {
    render(() => <SStoryStructure />)
    fireEvent.click(screen.getByText('사건 구조', {selector: 'summary'}))
    fireEvent.click(screen.getByText('LLM 입력', {selector: 'summary'}))
    fireEvent.input(screen.getByRole('textbox', {name: '사건 구조'}), {target: {value: '{'}})
    expect(screen.getByRole('alert').textContent).toBe('입력값을 확인해 주세요')
    expect(screen.queryByRole('textbox', {name: 'LLM 입력'})).toBeNull()
    chooseSelect(screen.getByRole('combobox', {name: '이야기 종류'}), 'breakdown')
    expect(screen.queryByRole('alert')).toBeNull()
    const input = screen.getByRole('textbox', {name: 'LLM 입력'}) as HTMLTextAreaElement
    const source = JSON.parse(JSON.parse(input.value)[1].content).structure
    expect(source.commonFailure).toEqual([{delta: -1, target: 'population'}])
  })

  it('should omit optional choices and effects in the preview and allow repeatable seed changes', () => {
    render(() => <SStoryStructure />)
    fireEvent.click(screen.getByText('사건 구조', {selector: 'summary'}))
    fireEvent.input(screen.getByRole('spinbutton', {name: '무작위 조합 시드'}), {
      target: {value: '42'},
    })
    const generated = screen.getByRole('textbox', {name: '사건 구조'}) as HTMLTextAreaElement
    expect(JSON.parse(generated.value)).toEqual(randomStructure(42, 'rescue'))
    const source = JSON.parse(generated.value)
    source.choices = [{action: '신호를 조사한다.', id: 'A'}]
    delete source.commonSuccess
    fireEvent.input(generated, {target: {value: JSON.stringify(source)}})
    expect(screen.queryByRole('heading', {name: '선택 B'})).toBeNull()
    expect(screen.queryByText('공통 성공 효과')).toBeNull()
    expect(screen.getByText('개입하지 않는다')).toBeTruthy()
    expect(screen.queryByRole('button', {name: '이야기 생성'})).toBeNull()
  })

  it('should provide place, name, trigger and story type separately from the simple structure', () => {
    render(() => <SStoryStructure />)
    fireEvent.click(screen.getByText('LLM 입력', {selector: 'summary'}))
    fireEvent.input(screen.getByRole('textbox', {name: '장소 이름'}), {target: {value: '아르카'}})
    chooseSelect(screen.getByRole('combobox', {name: '장소'}), 'icy')
    const input = screen.getByRole('textbox', {name: 'LLM 입력'}) as HTMLTextAreaElement
    const value = JSON.parse(JSON.parse(input.value)[1].content)
    expect(value.context.locationName).toBe('아르카')
    expect(value.context.place.id).toBe('icy')
    expect(value.context.planet.name).toBe('아르카')
    expect(value.context.trigger.id).toBe('exploration')
    expect(value.context).toHaveProperty('research')
    expect(value.context).toHaveProperty('artifacts')
    expect(value.context).toHaveProperty('work')
    expect(value.context.storyType).toEqual({id: 'rescue', name: '구조'})
    expect(value.structure).not.toHaveProperty('background')
    expect(value.structure.situation).not.toContain('아르카')
  })
})
