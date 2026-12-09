import type {EventChoice, OutcomeStory} from '../story-contract'

export const storyChoices = (action = '조사한다.', ignore = '무시한다.'): EventChoice[] => [
  {
    id: 'resolve-1',
    text: action,
  },
  {
    id: 'resolve-2',
    text: '기록을 먼저 대조한다.',
  },
  {id: 'ignore', text: ignore},
]
export const storyEndings = <Ending extends Omit<OutcomeStory, 'choiceId' | 'effects'>>(
  endings: readonly Ending[],
) =>
  (['resolve-1', 'resolve-2'] as const).flatMap((choiceId) =>
    endings.map((ending) => ({...ending, choiceId})),
  )
