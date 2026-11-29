/** @vitest-environment jsdom */
import {chooseSelect} from '../../../components/__tests__/select'
import {storyChoices, storyEndings} from './story-fixtures'
import {EFFECT_CONTEXT, EFFECT_PLANS} from './effect-fixtures'
import '@testing-library/jest-dom/vitest'
import {fireEvent, render, screen} from '@solidjs/testing-library'
import {createSignal, flush} from 'solid-js'
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest'
import {SEventStory} from '../SEventStory'
import {requestStory} from '../request-story'
import {requestModels} from '../request-models'
import {useStoryModels} from '../use-story-models'
import {randomDraft} from '../random-draft'
import {composeEvent} from '../compose'
import type {StoryResult} from '../story-contract'
vi.mock('../request-story', () => ({requestStory: vi.fn()}))
vi.mock('../request-models', () => ({requestModels: vi.fn()}))
beforeEach(() => {
  localStorage.removeItem('to-the-x.experiments.event-composition.model')
  vi.mocked(requestModels).mockResolvedValue({
    providers: [
      {id: 'ollama', models: ['local'], name: 'Ollama'},
      {id: 'openai', models: ['first', 'second'], name: 'OpenAI'},
    ],
    selection: {model: 'local', provider: 'ollama'},
  })
})
const composition = composeEvent({
  ...randomDraft(731),
  deadline: null,
  failure: false,
  minimumTurns: 1,
  partial: false,
  rate: 1,
  workload: 2,
})
if (!composition.ok) {
  throw new Error('Invalid fixture')
}
const event = composition.event
const success: StoryResult = {
  model: 'test',
  ok: true,
  story: {
    choices: storyChoices('조사한다.', '무시한다.'),
    context: EFFECT_CONTEXT,
    outcomes: storyEndings([
      {
        effects: EFFECT_PLANS[0].effects,
        kind: 'success',
        story: '기록을 확보했다.',
        title: '성공 결과',
      },
    ]),
    story: '<script>실행하지 않는 이야기</script>',
    title: '정적 속의 명령',
  },
}
afterEach(() => vi.clearAllMocks())
describe('SEventStory', () => {
  it('should discard playback when generating a new story or changing the draft', async () => {
    vi.mocked(requestStory).mockResolvedValue(success)
    const [draft, setDraft] = createSignal(composition.draft)
    render(() => {
      const models = useStoryModels()
      return <SEventStory draft={draft()} event={event} models={models} />
    })
    await Promise.resolve()
    flush()
    fireEvent.click(screen.getByRole('button', {name: '이야기 생성'}))
    await Promise.resolve()
    flush()
    fireEvent.click(screen.getByRole('button', {name: '조사한다.'}))
    fireEvent.click(screen.getByRole('button', {name: '턴 진행'}))
    expect(screen.getByRole('status', {name: '작업량'})).toHaveTextContent('1 / 2')
    fireEvent.click(screen.getByRole('button', {name: '이야기 생성'}))
    expect(screen.queryByRole('status', {name: '작업량'})).not.toBeInTheDocument()
    await Promise.resolve()
    flush()
    expect(screen.getByRole('button', {name: '조사한다.'})).toBeEnabled()
    expect(screen.queryByRole('button', {name: '턴 진행'})).not.toBeInTheDocument()
    setDraft({...draft(), workload: 3})
    flush()
    expect(screen.queryByRole('region', {name: '이벤트 이야기'})).not.toBeInTheDocument()
  })
  it('should filter model choices by provider and send the selection when generating', async () => {
    vi.mocked(requestStory).mockResolvedValue(success)
    render(() => {
      const models = useStoryModels()
      return <SEventStory draft={randomDraft(731)} event={event} models={models} />
    })
    await Promise.resolve()
    flush()
    chooseSelect(screen.getByRole('combobox', {name: '제공자'}), 'openai')
    expect((screen.getByRole('combobox', {name: '모델'}) as HTMLButtonElement).value).toBe('first')
    chooseSelect(screen.getByRole('combobox', {name: '모델'}), 'second')
    fireEvent.click(screen.getByRole('button', {name: '이야기 생성'}))
    expect(vi.mocked(requestStory).mock.calls[0][2]).toEqual({model: 'second', provider: 'openai'})
    await Promise.resolve()
    flush()
    expect(screen.getByRole('region', {name: '이벤트 이야기'})).toBeInTheDocument()
    chooseSelect(screen.getByRole('combobox', {name: '모델'}), 'first')
    expect(screen.queryByRole('region', {name: '이벤트 이야기'})).not.toBeInTheDocument()
  })
  it('should cancel active work when the provider changes', async () => {
    vi.mocked(requestStory).mockImplementation(() => new Promise(() => {}))
    render(() => {
      const models = useStoryModels()
      return <SEventStory draft={randomDraft(731)} event={event} models={models} />
    })
    await Promise.resolve()
    flush()
    fireEvent.click(screen.getByRole('button', {name: '이야기 생성'}))
    const signal = vi.mocked(requestStory).mock.calls[0][1]
    chooseSelect(screen.getByRole('combobox', {name: '제공자'}), 'openai')
    expect(signal.aborted).toBe(true)
    expect(screen.getByRole('button', {name: '이야기 생성'})).toBeEnabled()
  })
  it('should generate only on request and render returned prose as text', async () => {
    vi.mocked(requestStory).mockResolvedValue(success)
    const {container} = render(() => {
      const models = useStoryModels()
      return <SEventStory draft={randomDraft(731)} event={event} models={models} />
    })
    expect(requestStory).not.toHaveBeenCalled()
    await Promise.resolve()
    flush()
    fireEvent.click(screen.getByRole('button', {name: '이야기 생성'}))
    expect(screen.getByRole('button', {name: '생성 중'})).toBeDisabled()
    await Promise.resolve()
    flush()
    expect(screen.getByRole('region', {name: '이벤트 이야기'})).toHaveTextContent('정적 속의 명령')
    expect(container.querySelector('script')).toBeNull()
    expect(screen.getByRole('button', {name: '조사한다.'})).toBeEnabled()
    expect(screen.queryByText('기록을 확보했다.')).not.toBeInTheDocument()
  })
  it('should abort on cancel and ignore a late response', async () => {
    let complete: (value: StoryResult) => void = () => undefined
    vi.mocked(requestStory).mockImplementation(
      () =>
        new Promise((resolve) => {
          complete = resolve
        }),
    )
    render(() => {
      const models = useStoryModels()
      return <SEventStory draft={randomDraft(731)} event={event} models={models} />
    })
    await Promise.resolve()
    flush()
    fireEvent.click(screen.getByRole('button', {name: '이야기 생성'}))
    const signal = vi.mocked(requestStory).mock.calls[0][1]
    fireEvent.click(screen.getByRole('button', {name: '취소'}))
    expect(signal.aborted).toBe(true)
    complete(success)
    await Promise.resolve()
    flush()
    expect(screen.queryByRole('region', {name: '이벤트 이야기'})).not.toBeInTheDocument()
    expect(screen.getByRole('button', {name: '이야기 생성'})).toBeEnabled()
  })
  it('should discard results when the composition changes and abort on unmount', async () => {
    vi.mocked(requestStory).mockImplementation(() => new Promise(() => {}))
    const [draft, setDraft] = createSignal(randomDraft(731))
    const {unmount} = render(() => {
      const models = useStoryModels()
      return <SEventStory draft={draft()} event={event} models={models} />
    })
    await Promise.resolve()
    flush()
    fireEvent.click(screen.getByRole('button', {name: '이야기 생성'}))
    const first = vi.mocked(requestStory).mock.calls[0][1]
    setDraft(randomDraft(732))
    flush()
    expect(first.aborted).toBe(true)
    await Promise.resolve()
    flush()
    fireEvent.click(screen.getByRole('button', {name: '이야기 생성'}))
    const second = vi.mocked(requestStory).mock.calls[1][1]
    unmount()
    expect(second.aborted).toBe(true)
  })
  it('should show the approved failure text and allow an explicit retry', async () => {
    vi.mocked(requestStory).mockResolvedValue({code: 'output', ok: false})
    render(() => {
      const models = useStoryModels()
      return <SEventStory draft={randomDraft(731)} event={event} models={models} />
    })
    await Promise.resolve()
    flush()
    fireEvent.click(screen.getByRole('button', {name: '이야기 생성'}))
    await Promise.resolve()
    flush()
    expect(screen.getByRole('alert')).toHaveTextContent('생성 실패')
    expect(requestStory).toHaveBeenCalledTimes(1)
    expect(screen.getByRole('button', {name: '이야기 생성'})).toBeEnabled()
  })
})
