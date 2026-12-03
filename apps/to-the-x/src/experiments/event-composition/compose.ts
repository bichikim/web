import {createRandom} from '../../game/generation/random'
import {PLACES, PRESETS, TASKS, TRIGGERS} from './catalog'
import {COMPOSITION_VERSION} from './limits'
import {outcomeChances} from './outcome-chances'
import {eventLocation} from './event-location'
import {validateDraft} from './validate-draft'
import {DEFAULT_PLAYER, type PlayerContext} from '../../game/events/player-context'
import {type OutcomeChances, researchChances} from '../../game/events/research-chances'
import {createNarrativeContext} from '../../game/events/narrative-context'
import {selectEventArtifacts} from '../../game/events/event-artifacts'
import {ACTION_CHOICE_IDS, MINIMUM_ACTION_CHOICES} from './story-contract'
import type {ComposedEvent, CompositionResult, EventDraft, NarrationInput, Outcome} from './types'
const outcomeFrames = (draft: EventDraft, chances: OutcomeChances): readonly Outcome[] => {
  const condition = {
    deadline: draft.deadline,
    fraction: 1,
    kind: 'completion' as const,
    minimumTurns: draft.minimumTurns,
  }
  return [
    {chance: chances.success, condition, kind: 'success'},
    ...(draft.partial
      ? [
          {
            chance: chances.partial,
            condition,
            kind: 'partial' as const,
          },
        ]
      : []),
    ...(draft.failure
      ? [
          {
            chance: chances.failure,
            condition,
            kind: 'failure' as const,
          },
        ]
      : []),
    ...(draft.deadline === null
      ? []
      : [
          {
            chance: null,
            condition: {deadline: draft.deadline, fraction: 0, kind: 'expiry' as const},
            kind: 'closed' as const,
          },
        ]),
  ]
}
const choiceFrames = (event: ComposedEvent): NarrationInput['choiceRules']['frames'] => {
  const override = event.preset.taskPriorities?.[event.task.id]
  const priorities = override ?? event.preset.priorities
  const commitments =
    override === undefined
      ? event.preset.commitments
      : event.preset.taskCommitments?.[event.task.id]
  return priorities.map((priority, index) => ({
    id: ACTION_CHOICE_IDS[index],
    priority,
    ...(commitments === undefined ? {} : {commitment: commitments[index]}),
  }))
}
const narrationInput = (event: ComposedEvent): NarrationInput => ({
  actions: [
    {
      id: 'resolve',
      minimumTurns: event.work.minimumTurns,
      perTurn: event.work.perTurn,
      requirements: event.task.requirements,
      task: event.task.name,
      unit: event.task.unit,
      workload: event.work.amount,
    },
    {
      id: 'ignore',
      minimumTurns: 0,
      perTurn: 0,
      requirements: [],
      task: '무시',
      unit: event.task.unit,
      workload: 0,
    },
  ],
  actor: event.actor,
  artifacts: event.artifacts,
  choiceRules: {
    actionIds: ACTION_CHOICE_IDS,
    frames: choiceFrames(event),
    ignoreId: 'ignore',
    minimumActions: MINIMUM_ACTION_CHOICES,
  },
  completion: event.task.completion,
  deadline: event.work.deadline,
  facts: [
    ...new Set(
      [
        event.preset.publicFact,
        ...storyClues(event),
        event.preset.taskFacts?.[event.task.id],
        event.preset.informationRisk,
      ].filter((fact) => fact !== undefined),
    ),
  ],
  instructions: [
    '제목, 상황 이야기, 제공된 행동 ID에 대응하는 선택 설명, 낭독용 본문을 받음.',
    'LLM은 자원량·기한·성공 확률·효과·엔진에 없는 과제를 임의로 추가하지 않음.',
    '플레이어가 알 수 없는 사실을 문장으로 미리 알려 주지 않도록 함.',
  ],
  language: 'ko',
  location:
    event.planet === null
      ? `${event.locationName} ${event.place.name}`
      : `${event.planet.name} (${event.planet.kindName})${event.place.id === 'orbit' ? ` · ${event.place.name}` : ''}`,
  narrativeContext: createNarrativeContext({
    actor: event.actor,
    location: event.locationName,
    player: event.player,
    requirements: event.task.requirements,
  }),
  phase: 'situation',
  place: event.place.id,
  planet: event.planet,
  player: event.player,
  question: event.preset.question,
  research: event.research,
})
const storyClues = (event: ComposedEvent): readonly string[] => {
  const random = createRandom(event.seed, `event-clues:${event.preset.id}:${COMPOSITION_VERSION}`)
  const clue = event.preset.clues[Math.floor(random() * event.preset.clues.length)]
  const tension = event.preset.tensions[Math.floor(random() * event.preset.tensions.length)]
  return [clue, tension]
}
export const composeEvent = (
  input: unknown,
  player: PlayerContext = DEFAULT_PLAYER,
): CompositionResult => {
  const validation = validateDraft(input)
  if (!validation.ok) {
    return validation
  }
  const {draft} = validation
  const place = PLACES.find((entry) => entry.id === draft.place)
  const preset = PRESETS.find((entry) => entry.id === draft.preset)
  const task = TASKS.find((entry) => entry.id === draft.task)
  const trigger = TRIGGERS.find((entry) => entry.id === draft.trigger)
  if (place === undefined || preset === undefined || task === undefined || trigger === undefined) {
    return {fields: [], issues: ['input'], ok: false}
  }
  const estimatedTurns = Math.max(draft.minimumTurns, Math.ceil(draft.workload / draft.rate))
  const random = createRandom(draft.seed, `event-actor:${COMPOSITION_VERSION}`)
  const actor =
    preset.actors.length === 0 ? null : preset.actors[Math.floor(random() * preset.actors.length)]
  const location = eventLocation(draft.seed, place.id, draft.locationName)
  const research = researchChances(outcomeChances(draft), player.current.research[task.id] ?? 0)
  const event: ComposedEvent = {
    actor,
    artifacts: selectEventArtifacts({
      owned: player.artifacts ?? [],
      place: place.id,
      targets: preset.artifactTargets,
      task: task.id,
      trigger: trigger.id,
    }),
    estimatedTurns,
    hiddenFact: preset.hiddenFact,
    locationName: location.name,
    outcomes: outcomeFrames(draft, research.effective),
    place,
    planet: location.planet,
    player: {current: player.current, scale: player.scale},
    preset,
    research,
    seed: draft.seed,
    task,
    trigger,
    version: COMPOSITION_VERSION,
    work: {
      amount: draft.workload,
      deadline: draft.deadline,
      minimumTurns: draft.minimumTurns,
      perTurn: draft.rate,
    },
  }
  return {draft, event, narration: narrationInput(event), ok: true}
}
