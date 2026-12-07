import {createMemo, createSignal, For, Show, untrack} from 'solid-js'
import {PLACES} from './catalog'
import {composeBrief} from './brief/compose-brief'
import {downloadBrief} from './brief/download-brief'
import {ISSUE_NAMES} from './presentation'
import {SChoiceField} from './SChoiceField'
import {SEventTiming} from './SEventTiming'
import {SBriefResult} from './brief/SBriefResult'
import {SQuantityField} from './SQuantityField'
import type {EventSetup} from './brief/types'
import {useStoryModels} from './use-story-models'
import {SRandomComposition} from './SRandomComposition'
import {SOutcomeChances} from './SOutcomeChances'
import type {PlaybackSnapshot} from './playback-types'
import {usePlayerContext} from './use-player-context'
import {SPlayerContext} from './SPlayerContext'
import {useEventSetup} from './brief/use-event-setup'
import {randomPlayerContext} from './random-player-context'
const FORM_CLASSES = [
  'mx-auto grid w-full max-w-6xl gap-8 p-4 md:gap-10 md:p-6 ',
  'md:grid-cols-[minmax(16rem,22rem)_minmax(0,1fr)]',
].join('')
export const SEventComposition = () => {
  const models = useStoryModels()
  const input = useEventSetup(handleReplace)
  const player = usePlayerContext({onInvalidate: input.invalidate})
  function handleReplace(seed: number) {
    player.edit(randomPlayerContext(seed, player.value()))
  }
  const playerInput = createMemo(() => (player.failed() ? null : player.value()))
  const [snapshot, setSnapshot] = createSignal<PlaybackSnapshot | null>(null)
  const result = createMemo(() => composeBrief(input.draft(), player.value()))
  const composed = createMemo(() => {
    const current = composeBrief({...input.draft(), outcomeEdits: undefined}, player.value())
    return current.ok ? current : null
  })
  const handleExport = () => downloadBrief(input.draft(), snapshot(), player.value())
  const handleSnapshot = (value: PlaybackSnapshot | null) => {
    setSnapshot(value)
    // Record once for this snapshot with the current player context.
    untrack(() => player.record(value?.decision))
  }
  const invalid = (field: keyof EventSetup) => {
    const current = result()
    return !current.ok && current.fields.includes(field)
  }
  const issues = () => {
    const current = result()
    return current.ok ? [] : current.issues
  }
  return (
    <div class={FORM_CLASSES}>
      <div class="min-w-0 space-y-5">
        <SRandomComposition
          seed={input.draft().seed}
          invalid={invalid('seed')}
          onSeed={input.seed}
          onRandomize={input.randomize}
        />
        <SChoiceField
          label="장소"
          choices={PLACES}
          value={input.draft().place}
          invalid={invalid('place')}
          onChange={(value) => input.choose('place', value)}
        />
        <label class="grid min-w-0 gap-2 text-sm text-muted">
          장소 이름
          <input
            class={['s-select w-full', {'border-error': invalid('locationName')}]}
            type="text"
            value={input.locationName()}
            aria-invalid={invalid('locationName') ? 'true' : undefined}
            onInput={(event) => input.update('locationName', event.currentTarget.value)}
          />
        </label>
        <SChoiceField
          label="발생 계기"
          choices={input.choices().triggers}
          value={input.draft().trigger}
          invalid={invalid('trigger')}
          onChange={(value) => input.choose('trigger', value)}
        />
        <SChoiceField
          label="위기 해결 방법"
          choices={input.choices().tasks}
          value={input.draft().task}
          invalid={invalid('task')}
          onChange={(value) => input.choose('task', value)}
        />
        <div class="grid grid-cols-3 gap-3">
          <SQuantityField
            label="선택지 수"
            minimum={2}
            maximum={5}
            value={input.draft().choiceCount}
            invalid={invalid('choiceCount')}
            onInput={(value) => input.update('choiceCount', value)}
          />
          <SQuantityField
            label="최대 획득량"
            maximum={1000}
            value={input.draft().maximumGain}
            invalid={invalid('maximumGain')}
            onInput={(value) => input.update('maximumGain', value)}
          />
          <SQuantityField
            label="최대 손실량"
            maximum={1000}
            value={input.draft().maximumLoss}
            invalid={invalid('maximumLoss')}
            onInput={(value) => input.update('maximumLoss', value)}
          />
        </div>
        <SEventTiming
          draft={input.draft()}
          deadline={input.deadline()}
          invalid={invalid}
          onQuantity={input.update}
          onDeadline={input.setDuration}
          onUnlimited={input.setUnlimited}
        />
        <SPlayerContext
          value={player.form()}
          invalid={player.failed()}
          onInput={player.edit}
          place={input.locationName()}
          task={input.draft().task}
        />
        <SOutcomeChances
          draft={input.draft()}
          effective={
            composed()?.event.research.bonus ? composed()?.event.research.effective : undefined
          }
          invalid={invalid}
          onToggle={input.update}
          onChance={input.update}
        />
        <button
          class="s-button"
          type="button"
          onClick={handleExport}
          disabled={!result().ok || player.failed()}
        >
          JSON 내보내기
        </button>
      </div>
      <Show
        when={composed()}
        fallback={
          <div role="alert" class="text-sm text-error">
            <For each={issues()}>{(issue) => <p class="m-0">{ISSUE_NAMES[issue]}</p>}</For>
          </div>
        }
      >
        {(current) => (
          <SBriefResult
            draft={input.draft()}
            result={result()}
            onEdit={input.updateOutcome}
            composition={current()}
            models={models}
            onSnapshot={handleSnapshot}
            player={playerInput()}
          />
        )}
      </Show>
    </div>
  )
}
