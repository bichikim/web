import {For, Show} from 'solid-js'
import {STRUCTURE_FIELDS} from './catalog'
import {SStructureChoice} from './SStructureChoice'
import {SStructureEffects} from './SStructureEffects'
import type {StoryStructure} from './types'

export interface SStructurePreviewProps {
  readonly structure: StoryStructure
}

export const SStructurePreview = (props: SStructurePreviewProps) => (
  <section class="min-w-0 space-y-6" aria-label="조합 결과">
    <h2 class="m-0 text-lg font-medium">사건 구조</h2>
    <dl class="m-0 grid gap-x-6 gap-y-4 border-t border-line pt-5 sm:grid-cols-[5rem_minmax(0,1fr)]">
      <For each={STRUCTURE_FIELDS}>
        {(field) => (
          <>
            <dt>
              <h3 class="m-0 text-sm font-medium leading-7 text-muted">{field.name}</h3>
            </dt>
            <dd class="m-0 whitespace-pre-wrap break-words text-base leading-7">
              {props.structure[field.key]}
            </dd>
          </>
        )}
      </For>
    </dl>
    <div class="grid gap-5 md:grid-cols-2">
      <For each={props.structure.choices}>{(choice) => <SStructureChoice choice={choice} />}</For>
    </div>
    <Show when={(props.structure.commonSuccess?.length ?? 0) > 0}>
      <div class="space-y-2 border-t border-line pt-4">
        <h3 class="m-0 text-sm font-medium text-muted">공통 성공 효과</h3>
        <SStructureEffects effects={props.structure.commonSuccess} />
      </div>
    </Show>
    <Show when={(props.structure.commonFailure?.length ?? 0) > 0}>
      <div class="space-y-2 border-t border-line pt-4">
        <h3 class="m-0 text-sm font-medium text-muted">공통 실패 효과</h3>
        <SStructureEffects effects={props.structure.commonFailure} />
      </div>
    </Show>
    <p class="m-0 border-t border-line pt-4 text-sm text-muted">개입하지 않는다</p>
  </section>
)
