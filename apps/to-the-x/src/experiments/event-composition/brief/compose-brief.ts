import {type EffectContext, effectContextSchema} from '../../../game/events/effect-contract'
import {createSceneContext} from './create-scene-context'
import {createTaskScope} from './create-task-scope'
import {PLACES, TASKS, TRIGGERS} from '../catalog'
import {eventLocation} from '../event-location'
import {DEFAULT_PLAYER, type PlayerContext} from '../../../game/events/player-context'
import {researchChances} from '../../../game/events/research-chances'
import {createNarrativeContext} from '../../../game/events/narrative-context'
import {EVENT_ARTIFACTS, selectEventArtifacts} from '../../../game/events/event-artifacts'
import type {Outcome} from '../types'
import {ACTION_CHOICE_IDS} from '../story-contract'
import {createContext} from './create-context'
import {fixedOutcomes} from './fixed-outcomes'
import {validateSetup} from './validate-setup'
import {editOutcome} from './edit-outcome'
import {createResourceContext} from './create-resource-context'
import type {BriefResult, EventBrief} from './types'

export const composeBrief = (
  input: unknown,
  player: PlayerContext = DEFAULT_PLAYER,
  effectContext?: EffectContext,
): BriefResult => {
  const validation = validateSetup(input)
  if (!validation.ok) {
    return validation
  }
  const {draft} = validation
  const place = PLACES.find((entry) => entry.id === draft.place)
  const task = TASKS.find((entry) => entry.id === draft.task)
  const trigger = TRIGGERS.find((entry) => entry.id === draft.trigger)
  if (place === undefined || task === undefined || trigger === undefined) {
    return {fields: [], issues: ['input'], ok: false}
  }
  const DEFAULT_CHANCE = 25
  const TOTAL_CHANCE = 100
  const failure = draft.failure ? (draft.failureChance ?? DEFAULT_CHANCE) : 0
  const partial = draft.partial ? (draft.partialChance ?? DEFAULT_CHANCE) : 0
  const research = researchChances(
    {failure, partial, success: TOTAL_CHANCE - failure - partial},
    player.current.research[task.id] ?? 0,
  )
  const condition = {
    deadline: draft.deadline,
    fraction: 1,
    kind: 'completion' as const,
    minimumTurns: draft.minimumTurns,
  }
  const outcomes: Outcome[] = [
    {chance: research.effective.success, condition, kind: 'success'},
    ...(draft.partial
      ? [{chance: research.effective.partial, condition, kind: 'partial' as const}]
      : []),
    ...(draft.failure
      ? [{chance: research.effective.failure, condition, kind: 'failure' as const}]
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
  const location = eventLocation(draft.seed, place.id, draft.locationName)
  const event: EventBrief = {
    artifacts: selectEventArtifacts({
      owned: player.artifacts ?? [],
      place: place.id,
      targets: [...new Set(EVENT_ARTIFACTS.flatMap((artifact) => artifact.targets))],
      task: task.id,
      trigger: trigger.id,
    }),
    estimatedTurns: Math.max(draft.minimumTurns, Math.ceil(draft.workload / draft.rate)),
    locationName: location.name,
    outcomes,
    place,
    planet: location.planet,
    player: {current: player.current, scale: player.scale},
    research,
    seed: draft.seed,
    task,
    trigger: {id: trigger.id, name: trigger.name},
    work: {
      amount: draft.workload,
      deadline: draft.deadline,
      minimumTurns: draft.minimumTurns,
      perTurn: draft.rate,
    },
  }
  const context =
    effectContext === undefined
      ? createContext(event, draft)
      : effectContextSchema.parse(effectContext)
  const defaults = fixedOutcomes(
    draft,
    context,
    outcomes.flatMap((outcome) => (outcome.kind === 'closed' ? [] : [outcome.kind])),
  )
  const edits = draft.outcomeEdits ?? []
  if (
    edits.some(
      (edit) =>
        !defaults.some((plan) => plan.choiceId === edit.choiceId && plan.kind === edit.kind),
    )
  ) {
    return {fields: ['outcomeEdits'], issues: ['input'], ok: false}
  }
  const offered = defaults.map((plan) =>
    editOutcome({
      context,
      edit: edits.find((edit) => edit.choiceId === plan.choiceId && edit.kind === plan.kind),
      plan,
      setup: draft,
    }),
  )
  if (!offered.every((plan) => plan !== null)) {
    return {fields: ['outcomeEdits'], issues: ['input'], ok: false}
  }
  return {
    context,
    draft,
    event,
    narration: {
      choiceRules: {
        actionIds: ACTION_CHOICE_IDS.slice(0, draft.choiceCount - 1),
        ignoreId: 'ignore',
        total: draft.choiceCount,
      },
      context: {
        artifacts: event.artifacts,
        locationName: event.locationName,
        narrativeContext: createNarrativeContext({
          actor: null,
          location: event.locationName,
          player: event.player,
          requirements: task.requirements,
        }),
        place: event.place,
        planet: event.planet,
        player: event.player,
        research: event.research,
        resolutionMethod: event.task,
        scene: createSceneContext(event),
        taskScope: createTaskScope(task),
        trigger: event.trigger,
        work: event.work,
      },
      language: 'ko',
      outcomes: offered,
      resourceContext: createResourceContext(context, offered),
    },
    ok: true,
  }
}
