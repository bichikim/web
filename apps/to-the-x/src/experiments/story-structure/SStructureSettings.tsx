import {SChoiceField} from '../event-composition/SChoiceField'
import {SEventTiming} from '../event-composition/SEventTiming'
import {SPlayerContext} from '../event-composition/SPlayerContext'
import {SQuantityField} from '../event-composition/SQuantityField'
import type {usePlayerContext} from '../event-composition/use-player-context'
import type {StoryStructureState} from './use-story-structure'
import {outcomeChances} from '../event-composition/outcome-chances'

export interface SStructureSettingsProps {
  readonly input: StoryStructureState
  readonly player: ReturnType<typeof usePlayerContext>
}

export const SStructureSettings = (props: SStructureSettingsProps) => {
  const handleName = (event: InputEvent & {currentTarget: HTMLInputElement}) =>
    props.input.update('locationName', event.currentTarget.value)
  const handleFailure = (event: Event & {currentTarget: HTMLInputElement}) =>
    props.input.update('failure', event.currentTarget.checked)
  const chances = () => outcomeChances(props.input.draft())
  return (
    <div class="space-y-4">
      <div class="grid gap-3 sm:grid-cols-3">
        <SChoiceField
          label="장소"
          choices={props.input.options().places}
          value={props.input.draft().place}
          onChange={props.input.choosePlace}
        />
        <label class="grid min-w-0 gap-2 text-sm text-muted">
          장소 이름
          <input
            class="s-select w-full"
            type="text"
            value={props.input.locationName()}
            onInput={handleName}
          />
        </label>
        <SChoiceField
          label="발생 계기"
          choices={props.input.options().triggers}
          value={props.input.draft().trigger}
          onChange={(value) => props.input.update('trigger', value)}
        />
      </div>
      <details class="border-t border-line pt-3">
        <summary class="cursor-pointer text-sm text-muted">판정 조건</summary>
        <div class="mt-4 max-w-2xl space-y-4">
          <div class="text-sm text-muted">
            위기 해결 방법{' '}
            <span class="ml-3 text-paper">{props.input.context()?.resolutionMethod.name}</span>
          </div>
          <SEventTiming
            draft={props.input.draft()}
            deadline={props.input.deadline()}
            invalid={props.input.invalid}
            onQuantity={props.input.update}
            onDeadline={props.input.setDuration}
            onUnlimited={props.input.setUnlimited}
          />
          <label class="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              class="accent-signal"
              checked={props.input.draft().failure}
              onChange={handleFailure}
            />
            실패
          </label>
          <SQuantityField
            label="실패 %"
            minimum={1}
            maximum={99}
            value={chances().failure}
            disabled={!props.input.draft().failure}
            onInput={(value) => props.input.update('failureChance', value)}
          />
          <SQuantityField label="성공 %" value={chances().success} readOnly />
        </div>
      </details>
      <SPlayerContext
        value={props.player.form()}
        invalid={props.player.failed()}
        onInput={props.player.edit}
        place={props.input.locationName()}
        task={props.input.draft().task}
      />
    </div>
  )
}
