/** @vitest-environment jsdom */
import {storyChoices, storyEndings} from './story-fixtures'
import {EFFECT_CONTEXT, EFFECT_PLANS} from './effect-fixtures'
import '@testing-library/jest-dom/vitest'
import {fireEvent, render, screen} from '@solidjs/testing-library'
import {afterEach, describe, expect, it, vi} from 'vitest'
import {SEventPlayback} from '../SEventPlayback'
import {composeEvent} from '../compose'
import {randomDraft} from '../random-draft'
import type {EventStory} from '../story-contract'
import type {PlaybackSnapshot} from '../playback-types'
import {createMemo, createSignal, flush} from 'solid-js'
import {DEFAULT_PLAYER} from '../../../game/events/player-context'

const composition = composeEvent({
  ...randomDraft(731),
  deadline: 2,
  failure: true,
  failureChance: 20,
  minimumTurns: 2,
  partial: true,
  partialChance: 30,
  rate: 5,
  workload: 10,
})
if (!composition.ok) {
  throw new Error('Invalid fixture')
}
const event = composition.event
const story: EventStory = {
  choices: storyChoices('조사를 시작한다', '그냥 무시한다'),
  context: EFFECT_CONTEXT,
  outcomes: storyEndings([
    {
      effects: EFFECT_PLANS[0].effects,
      kind: 'success',
      story: '확보한 기록을 분석했다.',
      title: '기록 확보',
    },
    {
      effects: EFFECT_PLANS[1].effects,
      kind: 'partial',
      story: '기록을 얻었지만 설비를 잃었다.',
      title: '대가를 치른 발견',
    },
    {
      effects: EFFECT_PLANS[2].effects,
      kind: 'failure',
      story: '기록이 사라졌다.',
      title: '사라진 기록',
    },
  ]),
  story: '희미한 신호를 발견했다.',
  title: '신호',
}

afterEach(() => vi.restoreAllMocks())

describe('SEventPlayback', () => {
  it('should retain the exact alternative and reveal only its ending without applying another choice', () => {
    vi.spyOn(crypto, 'getRandomValues').mockImplementation((array) => {
      if (array instanceof Uint32Array) {
        array[0] = 0
      }
      return array
    })
    const alternative = {
      ...story,
      outcomes: story.outcomes.map((ending) => ({
        ...ending,
        story: `${ending.choiceId} ${ending.kind} 본문`,
      })),
    }
    const snapshots: PlaybackSnapshot[] = []
    const handleSnapshot = (snapshot: PlaybackSnapshot | null) => {
      if (snapshot !== null) {
        snapshots.push(snapshot)
      }
    }
    render(() => <SEventPlayback event={event} story={alternative} onSnapshot={handleSnapshot} />)
    fireEvent.click(screen.getByRole('button', {name: '기록을 먼저 대조한다.'}))
    expect(screen.getByRole('button', {name: '기록을 먼저 대조한다.'})).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    expect(screen.getByRole('button', {name: '조사를 시작한다'})).toHaveAttribute(
      'aria-pressed',
      'false',
    )
    expect(snapshots.at(-1)?.decision).toMatchObject({
      choiceId: 'resolve-2',
    })
    const decision = snapshots.at(-1)?.decision
    fireEvent.click(screen.getByRole('button', {name: '턴 진행'}))
    fireEvent.click(screen.getByRole('button', {name: '턴 진행'}))
    expect(screen.getByText('resolve-2 success 본문')).toBeInTheDocument()
    expect(screen.queryByText('resolve-1 success 본문')).not.toBeInTheDocument()
    expect(snapshots.at(-1)?.decision).toBe(decision)
  })
  it('should use research completed during work and freeze the settled probability', () => {
    vi.spyOn(crypto, 'getRandomValues').mockImplementation((array) => {
      if (array instanceof Uint32Array) {
        array[0] = Math.floor(0.6 * 2 ** 32)
      }
      return array
    })
    const snapshots: PlaybackSnapshot[] = []
    const [level, setLevel] = createSignal(0)
    render(() => {
      const composition = createMemo(() =>
        composeEvent(
          {
            ...randomDraft(731),
            deadline: 2,
            failure: true,
            failureChance: 20,
            minimumTurns: 2,
            partial: true,
            partialChance: 30,
            rate: 5,
            workload: 10,
          },
          {
            ...DEFAULT_PLAYER,
            current: {...DEFAULT_PLAYER.current, research: {[event.task.id]: level()}},
          },
        ),
      )
      const current = () => {
        const value = composition()
        if (!value.ok) {
          throw new Error('Invalid fixture')
        }
        return value.event
      }
      const handleSnapshot = (value: PlaybackSnapshot | null) => {
        if (value !== null) {
          snapshots.push(value)
        }
      }
      return <SEventPlayback event={current()} story={story} onSnapshot={handleSnapshot} />
    })
    fireEvent.click(screen.getByRole('button', {name: '조사를 시작한다'}))
    fireEvent.click(screen.getByRole('button', {name: '턴 진행'}))
    setLevel(8)
    flush()
    fireEvent.click(screen.getByRole('button', {name: '턴 진행'}))
    expect(screen.getByText('확보한 기록을 분석했다.')).toBeInTheDocument()
    expect(snapshots.at(-1)?.research?.bonus).toBe(20)
    setLevel(0)
    flush()
    expect(snapshots.at(-1)?.research?.bonus).toBe(20)
  })
  it.each([
    [0, 'success'],
    [0.6, 'partial'],
    [0.9, 'failure'],
  ] as const)(
    'should reveal only the selected ending after completion (draw %s)',
    (draw, outcome) => {
      const entropy = vi.spyOn(crypto, 'getRandomValues').mockImplementation((array) => {
        if (array instanceof Uint32Array) {
          array[0] = Math.floor(draw * 2 ** 32)
        }
        return array
      })
      const snapshots: PlaybackSnapshot[] = []
      const handleSnapshot = (snapshot: PlaybackSnapshot | null) => {
        if (snapshot !== null) {
          snapshots.push(snapshot)
        }
      }
      render(() => <SEventPlayback event={event} story={story} onSnapshot={handleSnapshot} />)
      expect(screen.queryByRole('button', {name: '턴 진행'})).not.toBeInTheDocument()
      for (const ending of story.outcomes) {
        expect(screen.queryByText(ending.story)).not.toBeInTheDocument()
      }
      fireEvent.click(screen.getByRole('button', {name: '조사를 시작한다'}))
      expect(screen.getByRole('button', {name: '그냥 무시한다'})).toBeDisabled()
      expect(entropy).not.toHaveBeenCalled()
      fireEvent.click(screen.getByRole('button', {name: '턴 진행'}))
      expect(screen.getByRole('status', {name: '작업량'})).toHaveTextContent('5 / 10')
      expect(entropy).not.toHaveBeenCalled()
      fireEvent.click(screen.getByRole('button', {name: '턴 진행'}))
      for (const ending of story.outcomes) {
        expect(screen.queryByText(ending.story) !== null).toBe(ending.kind === outcome)
      }
      expect(entropy).toHaveBeenCalledTimes(1)
      const completed = snapshots.at(-1)!
      expect(completed.context.world.applied).toEqual(['event'])
      expect(completed.changes.length).toBe(outcome === 'partial' ? 2 : 1)
      expect(
        completed.context.world.quantities.find((target) => target.id === 'stock:metal')?.value,
      ).toBe(outcome === 'failure' ? 80 : 81)
      expect(
        completed.context.world.quantities.find((target) => target.id === 'stock:food')?.value,
      ).toBe(outcome === 'success' ? 80 : 79)
      expect(screen.queryByText('효과')).not.toBeInTheDocument()
      expect(screen.queryByRole('button', {name: '턴 진행'})).not.toBeInTheDocument()
      fireEvent.click(screen.getByRole('button', {name: '조사를 시작한다'}))
      expect(entropy).toHaveBeenCalledTimes(1)
      expect(snapshots.at(-1)?.context).toEqual(completed.context)
    },
  )
  it('should end an ignored event without work, a draw or outcome prose', () => {
    const entropy = vi.spyOn(crypto, 'getRandomValues')
    const onSnapshot = vi.fn()
    render(() => <SEventPlayback event={event} story={story} onSnapshot={onSnapshot} />)
    fireEvent.click(screen.getByRole('button', {name: '그냥 무시한다'}))
    expect(screen.getByText('종료')).toBeInTheDocument()
    expect(screen.queryByRole('button', {name: '턴 진행'})).not.toBeInTheDocument()
    expect(screen.queryByRole('status', {name: '작업량'})).not.toBeInTheDocument()
    expect(entropy).not.toHaveBeenCalled()
    expect(onSnapshot.mock.calls.at(-1)?.[0]).toMatchObject({choiceId: 'ignore', decision: null})
    for (const ending of story.outcomes) {
      expect(screen.queryByText(ending.story)).not.toBeInTheDocument()
    }
  })
})
