import type {StoryModels} from './use-story-models'
import {SSelect} from '../../components/SSelect'
export interface SStoryModelsProps {
  readonly models: StoryModels
}
export const SStoryModels = (props: SStoryModelsProps) => {
  return (
    <div class="grid min-w-0 gap-4 sm:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
      <label class="grid min-w-0 gap-2 text-sm text-muted">
        제공자
        <SSelect
          aria-label="제공자"
          containerClass="w-full"
          disabled={props.models.catalog() === null}
          options={props.models
            .catalog()
            ?.providers.map((provider) => ({label: provider.name, value: provider.id}))}
          value={props.models.selection()?.provider ?? ''}
          onChange={props.models.chooseProvider}
        />
      </label>
      <label class="grid min-w-0 gap-2 text-sm text-muted">
        모델
        <SSelect
          aria-label="모델"
          containerClass="w-full"
          disabled={props.models.selection() === null}
          options={props.models.provider()?.models.map((model) => ({label: model, value: model}))}
          value={props.models.selection()?.model ?? ''}
          onChange={props.models.chooseModel}
        />
      </label>
    </div>
  )
}
