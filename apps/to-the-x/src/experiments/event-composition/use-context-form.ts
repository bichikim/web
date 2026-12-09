import {type Accessor, createMemo} from 'solid-js'
import {
  type EventTask,
  MAXIMUM_DECISIONS,
  type PastDecision,
  type PlayerContext,
  playerContextSchema,
} from '../../game/events/player-context'
import type {OwnedArtifact} from '../../game/events/event-artifacts'

interface UseContextFormProps {
  readonly value: Accessor<PlayerContext>
  readonly place: Accessor<string>
  readonly task: Accessor<EventTask>
  readonly onInput: (value: PlayerContext) => void
}
const INITIAL_IMPORTANCE = 5
export const useContextForm = (props: UseContextFormProps) => {
  const issues = createMemo(() => {
    const result = playerContextSchema.safeParse(props.value())
    return result.success ? [] : result.error.issues
  })
  const invalid = (...path: (string | number)[]) =>
    issues().some((issue) => issue.path.join('.') === path.join('.'))
  const current = (patch: Partial<PlayerContext['current']>) => {
    const value = props.value()
    props.onInput({...value, current: {...value.current, ...patch}})
  }
  const traits = (patch: Partial<PlayerContext['traits']>) => {
    const value = props.value()
    props.onInput({...value, traits: {...value.traits, ...patch}})
  }
  const research = (task: EventTask, level: number) =>
    current({research: {...props.value().current.research, [task]: level}})
  const artifact = (id: OwnedArtifact['id'], owned: boolean) => {
    const value = props.value()
    const artifacts = value.artifacts.filter((item) => item.id !== id)
    props.onInput({...value, artifacts: owned ? [...artifacts, {available: true, id}] : artifacts})
  }
  const decision = (index: number, patch: Partial<PastDecision>) => {
    const value = props.value()
    props.onInput({
      ...value,
      decisions: value.decisions.map((entry, position) =>
        position === index ? {...entry, ...patch} : entry,
      ),
    })
  }
  const addDecision = () => {
    const value = props.value()
    if (value.decisions.length < MAXIMUM_DECISIONS) {
      props.onInput({
        ...value,
        decisions: [
          ...value.decisions,
          {
            choice: 'resolve',
            id: crypto.randomUUID(),
            importance: INITIAL_IMPORTANCE,
            place: props.place(),
            summary: '',
            task: props.task(),
          },
        ],
      })
    }
  }
  const removeDecision = (index: number) => {
    const value = props.value()
    props.onInput({
      ...value,
      decisions: value.decisions.filter((_, position) => position !== index),
    })
  }
  return {
    addDecision,
    artifact,
    current,
    decision,
    invalid,
    removeDecision,
    research,
    traits,
  }
}
