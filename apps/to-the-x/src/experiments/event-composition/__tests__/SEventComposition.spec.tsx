/** @vitest-environment jsdom */
import {flush} from 'solid-js'
import {chooseSelect} from '../../../components/__tests__/select'
import {storyChoices, storyEndings} from './story-fixtures'
import '@testing-library/jest-dom/vitest'
import {fireEvent, render, screen, within} from '@solidjs/testing-library'
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest'
import {SEventComposition} from '../SEventComposition'
import {requestStory} from '../request-story'
import {requestModels} from '../request-models'
import {EFFECT_CONTEXT, EFFECT_PLANS} from './effect-fixtures'
import {DEFAULT_PLAYER} from '../../../game/events/player-context'
import {randomPlayerContext} from '../random-player-context'
import {EVENT_ARTIFACTS} from '../../../game/events/event-artifacts'

vi.mock('../request-story', () => ({requestStory: vi.fn()}))
vi.mock('../request-models', () => ({requestModels: vi.fn()}))
afterEach(() => vi.restoreAllMocks())
beforeEach(() => {
  localStorage.removeItem('to-the-x.experiments.event-composition.context')
  vi.mocked(requestModels).mockResolvedValue({
    providers: [{id: 'openai', models: ['gpt-6-luna'], name: 'OpenAI'}],
    selection: {model: 'gpt-6-luna', provider: 'openai'},
  })
})

describe('SEventComposition', () => {
  it('should edit each branch resource and amount in the exact LLM input', () => {
    render(() => <SEventComposition />)
    const choice = within(screen.getByRole('region', {name: '선택 A'}))
    const success = within(choice.getByRole('group', {name: '성공'}))
    const failure = within(choice.getByRole('group', {name: '실패'}))
    const other = within(screen.getByRole('region', {name: '선택 B'}))
    const otherGain = other.getByLabelText('획득 자원') as HTMLButtonElement
    const otherLoss = other.getByLabelText('손실 자원') as HTMLButtonElement
    const previousGain = otherGain.value
    const previousLoss = otherLoss.value
    chooseSelect(success.getByLabelText('획득 자원'), 'stock:energy')
    fireEvent.input(success.getByLabelText(/^획득량/), {target: {value: '1'}})
    chooseSelect(failure.getByLabelText('손실 자원'), 'stock:metal')
    fireEvent.input(failure.getByLabelText(/^손실량/), {target: {value: '3'}})
    expect(other.getByLabelText('획득 자원')).toHaveValue(previousGain)
    expect(other.getByLabelText('손실 자원')).toHaveValue(previousLoss)
    const brief = JSON.parse(
      (screen.getByLabelText('LLM 입력', {selector: 'textarea'}) as HTMLTextAreaElement).value,
    )
    expect(
      brief.outcomes.find(
        (entry: {choiceId: string; kind: string}) =>
          entry.choiceId === 'resolve-1' && entry.kind === 'success',
      ).amounts,
    ).toEqual([{delta: 1, maximumChange: 10, name: '에너지', target: 'stock:energy'}])
    expect(
      brief.outcomes.find(
        (entry: {choiceId: string; kind: string}) =>
          entry.choiceId === 'resolve-1' && entry.kind === 'failure',
      ).amounts,
    ).toEqual([{delta: -3, maximumChange: 10, name: '금속', target: 'stock:metal'}])
  })
  it('should retain the focused editor when empty or over budget and recover without replacing the input', async () => {
    render(() => <SEventComposition />)
    await Promise.resolve()
    flush()
    const choice = within(screen.getByRole('region', {name: '선택 A'}))
    const success = within(choice.getByRole('group', {name: '성공'}))
    const amount = success.getByLabelText(/^획득량/)
    amount.focus()
    flush()
    fireEvent.input(amount, {target: {value: ''}})
    expect(amount).toHaveFocus()
    expect(success.getByLabelText(/^획득량/)).toBe(amount)
    expect(screen.getByRole('button', {name: '이야기 생성'})).toBeDisabled()
    expect(screen.queryByLabelText('LLM 입력', {selector: 'textarea'})).not.toBeInTheDocument()
    fireEvent.input(amount, {target: {value: '11'}})
    expect(amount).toHaveAttribute('aria-invalid', 'true')
    fireEvent.input(amount, {target: {value: '1'}})
    expect(amount).not.toHaveAttribute('aria-invalid')
    expect(screen.getByRole('button', {name: '이야기 생성'})).toBeEnabled()
    expect(success.getByLabelText(/^획득량/)).toBe(amount)
  })

  it('should edit total choices and effect limits without reintroducing a template', () => {
    render(() => <SEventComposition />)
    fireEvent.input(screen.getByLabelText('선택지 수'), {
      target: {value: '5'},
    })
    fireEvent.input(screen.getByLabelText('최대 획득량'), {
      target: {value: '3'},
    })
    fireEvent.input(screen.getByLabelText('최대 손실량'), {
      target: {value: '2'},
    })
    const input = screen.getByLabelText('LLM 입력', {selector: 'textarea'}) as HTMLTextAreaElement
    const brief = JSON.parse(input.value)
    expect(brief.choiceRules).toEqual({
      actionIds: ['resolve-1', 'resolve-2', 'resolve-3', 'resolve-4'],
      ignoreId: 'ignore',
      total: 5,
    })
    expect(brief.outcomes).toHaveLength(8)
    for (const outcome of brief.outcomes) {
      for (const amount of outcome.amounts) {
        expect(Math.abs(amount.delta)).toBeLessThanOrEqual(amount.delta > 0 ? 3 : 2)
      }
    }
    expect(screen.queryByRole('combobox', {name: '이야기 뼈대'})).not.toBeInTheDocument()
    fireEvent.input(screen.getByLabelText('선택지 수'), {
      target: {value: '1'},
    })
    expect(screen.getByLabelText('선택지 수')).toHaveAttribute('aria-invalid', 'true')
    expect(screen.getByRole('button', {name: 'JSON 내보내기'})).toBeDisabled()
  })
  it('should randomize and persist context with the event and reproduce it from its seed', () => {
    render(() => <SEventComposition />)
    fireEvent.click(screen.getByText('맥락', {selector: 'summary'}))
    const entropy = vi.spyOn(Math, 'random').mockReturnValue(1234 / 2 ** 32)
    try {
      fireEvent.click(screen.getByRole('button', {name: '무작위 조합'}))
    } finally {
      entropy.mockRestore()
    }
    const key = 'to-the-x.experiments.event-composition.context'
    const context = randomPlayerContext(1234, DEFAULT_PLAYER)
    expect(JSON.parse(localStorage.getItem(key)!).player).toEqual(context)
    expect(screen.getByRole('spinbutton', {name: '무작위 조합 시드'})).toHaveValue(1234)
    expect(
      within(screen.getByRole('group', {name: '현재 상태'})).getByRole('spinbutton', {
        name: '식량',
      }),
    ).toHaveValue(context.current.food)
    for (const artifact of EVENT_ARTIFACTS) {
      expect(
        (screen.getByRole('checkbox', {name: artifact.name}) as HTMLInputElement).checked,
      ).toBe(context.artifacts.some((owned) => owned.id === artifact.id))
    }
    const seed = screen.getByRole('spinbutton', {name: '무작위 조합 시드'})
    fireEvent.input(seed, {target: {value: '44'}})
    expect(JSON.parse(localStorage.getItem(key)!).player.current).not.toEqual(context.current)
    fireEvent.input(seed, {target: {value: '1234'}})
    expect(JSON.parse(localStorage.getItem(key)!).player).toEqual(context)
    fireEvent.input(seed, {target: {value: '-1'}})
    expect(JSON.parse(localStorage.getItem(key)!).player).toEqual(context)
  })
  it('should expose only relevant artifact capabilities in the public LLM input', () => {
    render(() => <SEventComposition />)
    fireEvent.click(screen.getByText('맥락', {selector: 'summary'}))
    chooseSelect(screen.getByRole('combobox', {name: '장소'}), 'rocky')
    chooseSelect(screen.getByRole('combobox', {name: '위기 해결 방법'}), 'analysis')
    fireEvent.click(screen.getByRole('checkbox', {name: '보조 AI 에이전트'}))
    const input = screen.getByRole('textbox', {name: 'LLM 입력'}) as HTMLTextAreaElement
    expect(JSON.parse(input.value).context.artifacts).toEqual([
      expect.objectContaining({id: 'ai-support-system'}),
    ])
    expect(JSON.parse(input.value).context.player).not.toHaveProperty('traits')
    expect(JSON.parse(input.value).context.player).not.toHaveProperty('decisions')
    chooseSelect(screen.getByRole('combobox', {name: '위기 해결 방법'}), 'negotiation')
    expect(JSON.parse(input.value).context.artifacts).toEqual([])
    expect(screen.getByRole('checkbox', {name: '보조 AI 에이전트'})).toBeChecked()
  })
  it('should preserve generated work when recording a choice and editing only research', async () => {
    const warning = vi.spyOn(console, 'warn')
    vi.mocked(requestStory).mockResolvedValue({
      model: 'gpt-6-luna',
      ok: true,
      story: {
        choices: storyChoices('조사를 시작한다.', '무시한다.'),
        context: EFFECT_CONTEXT,
        id: 'memory-regression',
        outcomes: storyEndings(
          EFFECT_PLANS.map((plan) => ({
            ...plan,
            story: `${plan.kind} 본문`,
            title: plan.kind,
          })),
        ),
        story: '신호를 관측했다.',
        title: '관측',
      },
    })
    render(() => <SEventComposition />)
    await Promise.resolve()
    flush()
    chooseSelect(screen.getByRole('combobox', {name: '위기 해결 방법'}), 'analysis')
    fireEvent.click(screen.getByRole('checkbox', {name: '중간'}))
    fireEvent.click(screen.getByRole('button', {name: '이야기 생성'}))
    await Promise.resolve()
    flush()
    fireEvent.click(screen.getByRole('button', {name: '조사를 시작한다.'}))
    expect(
      JSON.parse(localStorage.getItem('to-the-x.experiments.event-composition.context')!).player,
    ).toMatchObject({
      decisions: [{choiceId: 'resolve-1'}],
      traits: {curiosity: 5},
    })
    expect(screen.getByRole('button', {name: '턴 진행'})).toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', {name: '턴 진행'}))
    fireEvent.click(screen.getByText('맥락', {selector: 'summary'}))
    const research = within(screen.getByRole('group', {name: '연구 수준'}))
    fireEvent.input(research.getByRole('spinbutton', {name: '분석'}), {target: {value: '8'}})
    expect(screen.getByRole('status', {name: '작업량'})).toHaveTextContent('1 / 2턴')
    expect(screen.getByRole('spinbutton', {name: '성공 %'})).toHaveValue(70)
    expect(screen.getByRole('button', {name: '턴 진행'})).toBeInTheDocument()
    expect(warning).not.toHaveBeenCalled()
    expect(
      JSON.parse(localStorage.getItem('to-the-x.experiments.event-composition.context')!).player
        .traits.curiosity,
    ).toBe(5)
  })
  it('should filter incompatible choices and repair dependent selections without discarding the name', () => {
    render(() => <SEventComposition />)
    fireEvent.input(screen.getByRole('textbox', {name: '장소 이름'}), {
      target: {value: '푸른 고리'},
    })
    chooseSelect(screen.getByRole('combobox', {name: '장소'}), 'gas-giant')
    expect(
      within(screen.getByRole('combobox', {name: '발생 계기'})).queryByRole('option', {
        name: '시설 운영',
      }),
    ).not.toBeInTheDocument()
    expect(
      within(screen.getByRole('combobox', {name: '위기 해결 방법'})).queryByRole('option', {
        name: '제작·수리',
      }),
    ).not.toBeInTheDocument()
    chooseSelect(screen.getByRole('combobox', {name: '장소'}), 'icy')
    expect(screen.queryByRole('combobox', {name: '이야기 뼈대'})).not.toBeInTheDocument()
    chooseSelect(screen.getByRole('combobox', {name: '장소'}), 'mothership')
    expect(screen.getByRole('combobox', {name: '발생 계기'})).toHaveValue('operation')
    expect(screen.queryByRole('combobox', {name: '이야기 뼈대'})).not.toBeInTheDocument()
    expect(screen.getByRole('textbox', {name: '장소 이름'})).toHaveValue('푸른 고리')
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })
  it('should separate random controls and edit the single location name and outcome probabilities', () => {
    render(() => <SEventComposition />)
    const random = screen.getByRole('region', {name: '무작위 조합'})
    expect(within(random).getByRole('spinbutton', {name: '무작위 조합 시드'})).toBeInTheDocument()
    expect(within(random).queryByRole('textbox', {name: '장소 이름'})).not.toBeInTheDocument()
    expect(screen.queryByRole('textbox', {name: '현장 이름'})).not.toBeInTheDocument()
    fireEvent.input(screen.getByRole('textbox', {name: '장소 이름'}), {
      target: {value: '푸른 고리'},
    })
    for (const name of ['실패', '중간']) {
      const checkbox = screen.getByRole('checkbox', {name}) as HTMLInputElement
      if (!checkbox.checked) {
        fireEvent.click(checkbox)
      }
    }
    fireEvent.input(screen.getByRole('spinbutton', {name: '실패 %'}), {target: {value: '30'}})
    fireEvent.input(screen.getByRole('spinbutton', {name: '중간 %'}), {target: {value: '20'}})
    expect(screen.getByRole('spinbutton', {name: '성공 %'})).toHaveValue(50)
    const narration = JSON.parse(
      (screen.getByRole('textbox', {name: 'LLM 입력'}) as HTMLTextAreaElement).value,
    )
    expect(narration.context.locationName).toBe('푸른 고리')
    expect(narration.choiceRules).toMatchObject({
      actionIds: ['resolve-1', 'resolve-2'],
      ignoreId: 'ignore',
      total: 3,
    })
    fireEvent.input(screen.getByRole('spinbutton', {name: '실패 %'}), {target: {value: '90'}})
    expect(screen.getByRole('spinbutton', {name: '중간 %'})).toHaveAttribute('aria-invalid', 'true')
    expect(screen.getByRole('button', {name: 'JSON 내보내기'})).toBeDisabled()
  })
  it('should offer only exploration and facility operation and omit transit locations', () => {
    render(() => <SEventComposition />)
    const trigger = screen.getByRole('combobox', {name: '발생 계기'})
    fireEvent.keyDown(trigger, {key: 'ArrowDown'})
    expect(
      within(screen.getByRole('listbox', {name: '발생 계기'}))
        .getAllByRole('option')
        .map((option) => option.textContent),
    ).toEqual(['탐사', '시설 운영'])
    fireEvent.keyDown(trigger, {key: 'Escape'})
    fireEvent.keyDown(screen.getByRole('combobox', {name: '장소'}), {key: 'ArrowDown'})
    expect(
      within(screen.getByRole('listbox', {name: '장소'})).queryByRole('option', {
        name: '항해 구간',
      }),
    ).not.toBeInTheDocument()
  })
  it('should display the same named parent planet in orbit results and the LLM input', () => {
    render(() => <SEventComposition />)
    chooseSelect(screen.getByRole('combobox', {name: '위기 해결 방법'}), 'analysis')
    chooseSelect(screen.getByRole('combobox', {name: '장소'}), 'orbit')
    const input = screen.getByRole('textbox', {name: 'LLM 입력'}) as HTMLTextAreaElement
    const narration = JSON.parse(input.value)
    expect(narration.context.planet).toMatchObject({
      id: expect.any(String),
      kind: expect.any(String),
      name: expect.any(String),
    })
    expect(screen.getByRole('region', {name: '조합 결과'})).toHaveTextContent(
      narration.context.planet.name,
    )
    expect(narration).not.toHaveProperty('site')
    chooseSelect(screen.getByRole('combobox', {name: '장소'}), 'asteroids')
    expect(JSON.parse(input.value).context.planet).toBeNull()
  })
  it('should update the live estimate and prevent export for an impossible deadline', () => {
    render(() => <SEventComposition />)
    fireEvent.input(screen.getByRole('spinbutton', {name: '작업량'}), {target: {value: '40'}})
    fireEvent.input(screen.getByRole('spinbutton', {name: '턴당 투입량'}), {target: {value: '20'}})
    fireEvent.input(screen.getByRole('spinbutton', {name: '최소 소요 턴'}), {target: {value: '3'}})
    const noDeadline = screen.getByRole('checkbox', {name: '기한 없음'})
    if ((noDeadline as HTMLInputElement).checked) {
      fireEvent.click(noDeadline)
    }
    fireEvent.input(screen.getByRole('spinbutton', {name: '기한'}), {target: {value: '3'}})
    expect(screen.getByRole('status', {name: '예상 소요 턴'})).toHaveTextContent('3')
    fireEvent.input(screen.getByRole('spinbutton', {name: '기한'}), {target: {value: '2'}})
    expect(screen.getByRole('alert')).toHaveTextContent('기한 안에 완료할 수 없음')
    expect(screen.getByRole('button', {name: 'JSON 내보내기'})).toBeDisabled()
    expect(screen.queryByRole('region', {name: 'LLM 입력'})).not.toBeInTheDocument()
  })
  it('should mark invalid quantities and time constraints and recover when corrected', () => {
    render(() => <SEventComposition />)
    const workload = screen.getByRole('spinbutton', {name: '작업량'})
    const rate = screen.getByRole('spinbutton', {name: '턴당 투입량'})
    const minimum = screen.getByRole('spinbutton', {name: '최소 소요 턴'})
    const deadline = screen.getByRole('spinbutton', {name: '기한'})
    fireEvent.input(workload, {target: {value: ''}})
    fireEvent.input(rate, {target: {value: '0'}})
    expect(workload).toHaveAttribute('aria-invalid', 'true')
    expect(rate).toHaveAttribute('aria-invalid', 'true')
    expect(screen.queryByRole('button', {name: '복사'})).not.toBeInTheDocument()
    fireEvent.input(workload, {target: {value: '40'}})
    fireEvent.input(rate, {target: {value: '20'}})
    const unlimited = screen.getByRole('checkbox', {name: '기한 없음'}) as HTMLInputElement
    if (unlimited.checked) {
      fireEvent.click(unlimited)
    }
    fireEvent.input(minimum, {target: {value: '4'}})
    fireEvent.input(deadline, {target: {value: '3'}})
    expect(minimum).toHaveAttribute('aria-invalid', 'true')
    expect(deadline).toHaveAttribute('aria-invalid', 'true')
    fireEvent.input(deadline, {target: {value: '4'}})
    expect(minimum).not.toHaveAttribute('aria-invalid')
    expect(deadline).not.toHaveAttribute('aria-invalid')
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(screen.getByRole('button', {name: 'JSON 내보내기'})).toBeEnabled()
    expect(screen.getByRole('button', {name: '복사'})).toBeInTheDocument()
  })
  it('should omit disabled outcomes and story templates from the LLM payload', () => {
    render(() => <SEventComposition />)
    const outcomes = screen.getByRole('region', {name: '조합 결과'})
    const partial = screen.getByRole('checkbox', {name: '중간'}) as HTMLInputElement
    const failure = screen.getByRole('checkbox', {name: '실패'}) as HTMLInputElement
    if (partial.checked) {
      fireEvent.click(partial)
    }
    if (failure.checked) {
      fireEvent.click(failure)
    }
    expect(within(outcomes).queryByRole('heading', {name: '중간'})).not.toBeInTheDocument()
    expect(within(outcomes).queryByRole('heading', {name: '실패'})).not.toBeInTheDocument()
    const payload = (screen.getByRole('textbox', {name: 'LLM 입력'}) as HTMLTextAreaElement).value
    expect(payload).not.toContain('위험 요소를 없애면 그곳의 생존 기반도 함께 무너짐.')
    const brief = JSON.parse(payload)
    expect(brief.outcomes.every((entry: {kind: string}) => entry.kind === 'success')).toBe(true)
    expect(brief).not.toHaveProperty('frames')
    expect(brief.context).not.toHaveProperty('preset')
    expect(brief).toMatchObject({language: 'ko'})
  })
  it('should allow ordinary keyboard copying when the clipboard API rejects a write', async () => {
    const writeText = vi.fn().mockRejectedValue(new Error('Permission denied'))
    const original = Object.getOwnPropertyDescriptor(navigator, 'clipboard')
    Object.defineProperty(navigator, 'clipboard', {configurable: true, value: {writeText}})
    render(() => <SEventComposition />)
    fireEvent.click(screen.getByRole('button', {name: '복사'}))
    await Promise.resolve()
    flush()
    const payload = screen.getByRole('textbox', {name: 'LLM 입력'}) as HTMLTextAreaElement
    expect(payload).toHaveFocus()
    expect(payload.selectionEnd - payload.selectionStart).toBe(payload.value.length)
    expect(writeText).toHaveBeenCalledWith(payload.value)
    if (original === undefined) {
      Reflect.deleteProperty(navigator, 'clipboard')
    } else {
      Object.defineProperty(navigator, 'clipboard', original)
    }
  })
})
