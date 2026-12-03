import {For, Match, Show, Switch} from 'solid-js'
import {EXPERIMENTS} from './catalog'
import type {ExperimentLocation} from './location'
import {SEventComposition} from './event-composition/SEventComposition'
import {SStoryStructure} from './story-structure/SStoryStructure'
import {SDesignSystem} from './design-system/SDesignSystem'
export interface SExperimentsProps {
  readonly location?: ExperimentLocation
}
export const SExperiments = (props: SExperimentsProps) => (
  <main class="flex h-dvh min-h-0 flex-col overflow-hidden" aria-label="실험">
    <header class="flex min-h-11 shrink-0 flex-wrap items-center justify-between gap-3 border-b border-line px-3 py-2">
      <h1 class="m-0 text-base font-medium">
        {EXPERIMENTS.find(
          (entry) => props.location?.kind === 'experiment' && entry.id === props.location.id,
        )?.name ?? '실험'}
      </h1>
      <div class="flex flex-wrap gap-2">
        <Show when={props.location?.kind === 'experiment'}>
          <a class="s-button min-h-8 px-3 py-1 text-xs" href="#/experiments">
            실험 목록
          </a>
        </Show>
        <a class="s-button min-h-8 px-3 py-1 text-xs" href="#/encyclopedia">
          백과사전
        </a>
        <a class="s-button min-h-8 px-3 py-1 text-xs" href="#">
          게임으로
        </a>
      </div>
    </header>
    <div class="min-h-0 flex-1 overflow-y-auto">
      <Switch
        fallback={
          <ul class="mx-auto m-0 grid w-full max-w-6xl list-none gap-3 p-4 md:p-6">
            <For each={EXPERIMENTS}>
              {(experiment) => (
                <li>
                  <a
                    class="s-button min-h-16 w-full justify-between text-left"
                    href={experiment.href}
                  >
                    {experiment.name}
                    <span aria-hidden="true">→</span>
                  </a>
                </li>
              )}
            </For>
          </ul>
        }
      >
        <Match
          when={props.location?.kind === 'experiment' && props.location.id === 'event-composition'}
        >
          <SEventComposition />
        </Match>
        <Match
          when={props.location?.kind === 'experiment' && props.location.id === 'story-structure'}
        >
          <SStoryStructure />
        </Match>
        <Match
          when={props.location?.kind === 'experiment' && props.location.id === 'design-system'}
        >
          <SDesignSystem />
        </Match>
      </Switch>
    </div>
  </main>
)
