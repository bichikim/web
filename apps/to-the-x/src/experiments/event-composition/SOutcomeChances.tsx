import {For} from 'solid-js'
import {outcomeChances} from './outcome-chances'
import {SQuantityField} from './SQuantityField'
import type {EventDraft} from './types'
import type {OutcomeChances} from '../../game/events/research-chances'
const OPTIONAL = [
  {chance: 'failureChance', key: 'failure', label: '실패'},
  {chance: 'partialChance', key: 'partial', label: '중간'},
] as const
const MAXIMUM_CHANCE = 99
export interface SOutcomeChancesProps {
  readonly draft: Omit<EventDraft, 'preset'>
  readonly effective?: OutcomeChances
  readonly invalid: (field: keyof Omit<EventDraft, 'preset'>) => boolean
  readonly onToggle: (field: 'failure' | 'partial', enabled: boolean) => void
  readonly onChance: (field: 'failureChance' | 'partialChance', value: number) => void
}
export const SOutcomeChances = (props: SOutcomeChancesProps) => {
  const chances = () => props.effective ?? outcomeChances(props.draft)
  return (
    <div class="grid grid-cols-3 items-end gap-3 border-t border-line pt-4">
      <SQuantityField label="성공 %" value={chances().success} minimum={1} readOnly />
      <For each={OPTIONAL}>
        {(outcome) => (
          <div class="space-y-2">
            <label class="flex min-h-8 items-center gap-2 text-sm">
              <input
                class="accent-signal"
                type="checkbox"
                checked={props.draft[outcome.key]}
                onChange={(event) => props.onToggle(outcome.key, event.currentTarget.checked)}
              />
              {outcome.label}
            </label>
            <SQuantityField
              label={`${outcome.label} %`}
              value={chances()[outcome.key]}
              minimum={1}
              maximum={MAXIMUM_CHANCE}
              disabled={!props.draft[outcome.key]}
              invalid={props.invalid(outcome.chance)}
              readOnly={props.effective !== undefined}
              onInput={(value) => props.onChance(outcome.chance, value)}
            />
          </div>
        )}
      </For>
    </div>
  )
}
