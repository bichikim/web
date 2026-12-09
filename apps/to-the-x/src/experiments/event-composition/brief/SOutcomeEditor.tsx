import {createMemo, For} from 'solid-js'
import type {EffectContext} from '../../../game/events/effect-contract'
import {SChoiceField} from '../SChoiceField'
import {SQuantityField} from '../SQuantityField'
import {OUTCOME_NAMES} from '../presentation'
import {editOutcome} from './edit-outcome'
import type {EffectSelection, EventSetup, OfferedOutcome, OutcomeEdit} from './types'

const DIRECTIONS = [
  {amount: '획득량', key: 'gain', resource: '획득 자원'},
  {amount: '손실량', key: 'loss', resource: '손실 자원'},
] as const
type Direction = (typeof DIRECTIONS)[number]['key']
export interface SOutcomeEditorProps {
  readonly choiceId: OutcomeEdit['choiceId']
  readonly kind: OutcomeEdit['kind']
  readonly plan: OfferedOutcome
  readonly context: EffectContext
  readonly draft: EventSetup
  readonly onChange: (edit: OutcomeEdit) => void
}
export const SOutcomeEditor = (props: SOutcomeEditorProps) => {
  const targets = createMemo(() =>
    props.context.world.quantities.filter((target) => target.kind !== 'resolution'),
  )
  const initial = (direction: Direction): EffectSelection => {
    const amount = props.plan.amounts.find((entry) =>
      direction === 'gain' ? entry.delta > 0 : entry.delta < 0,
    )
    return {amount: Math.abs(amount?.delta ?? 0), target: amount?.target ?? targets()[0].id}
  }
  const selected = createMemo<OutcomeEdit>(
    () =>
      props.draft.outcomeEdits?.find(
        (edit) => edit.choiceId === props.choiceId && edit.kind === props.kind,
      ) ?? {
        choiceId: props.choiceId,
        gain: props.kind === 'failure' ? null : initial('gain'),
        kind: props.kind,
        loss: props.kind === 'success' ? null : initial('loss'),
      },
  )
  const directions = () =>
    DIRECTIONS.filter((direction) =>
      direction.key === 'gain' ? props.kind !== 'failure' : props.kind !== 'success',
    )
  const selection = (key: Direction) => selected()[key] ?? initial(key)
  const maximum = (key: Direction) => {
    const target = targets().find((entry) => entry.id === selection(key).target)
    const available =
      target === undefined ? 0 : key === 'gain' ? target.maximum - target.value : target.value
    return Math.min(available, key === 'gain' ? props.draft.maximumGain : props.draft.maximumLoss)
  }
  const invalid = () =>
    editOutcome({
      context: props.context,
      edit: selected(),
      plan: props.plan,
      setup: props.draft,
    }) === null
  const handleTarget = (key: Direction, target: string) =>
    props.onChange({...selected(), [key]: {...selection(key), target}})
  const handleAmount = (key: Direction, amount: number) =>
    props.onChange({...selected(), [key]: {...selection(key), amount}})
  return (
    <fieldset class="m-0 min-w-0 space-y-3 border-0 p-0">
      <legend class="mb-2 text-sm text-muted">{OUTCOME_NAMES[props.kind]}</legend>
      <For each={directions()}>
        {(direction) => (
          <div class="grid min-w-0 grid-cols-[minmax(0,1fr)_minmax(5rem,0.6fr)] gap-3">
            <SChoiceField
              label={direction.resource}
              choices={targets()}
              value={selection(direction.key).target}
              invalid={invalid()}
              onChange={(target) => handleTarget(direction.key, target)}
            />
            <SQuantityField
              label={direction.amount}
              value={selection(direction.key).amount}
              maximum={maximum(direction.key)}
              minimum={props.kind === 'partial' && direction.key === 'loss' ? 1 : 0}
              showRange
              invalid={invalid()}
              onInput={(amount) => handleAmount(direction.key, amount)}
            />
          </div>
        )}
      </For>
    </fieldset>
  )
}
