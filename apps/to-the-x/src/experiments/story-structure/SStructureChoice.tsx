import {For, Show} from 'solid-js'
import {SStructureEffects} from './SStructureEffects'
import type {StructureChoice} from './types'

export interface SStructureChoiceProps {
  readonly choice: StructureChoice
}

const OUTCOMES = [
  {key: 'success', name: '성공 결과·효과'},
  {key: 'failure', name: '실패 결과·효과'},
] as const

export const SStructureChoice = (props: SStructureChoiceProps) => (
  <section class="min-w-0 space-y-5 border border-line bg-deep p-4 sm:p-5">
    <h3 class="m-0 text-lg font-medium text-signal">선택 {props.choice.id}</h3>
    <div class="space-y-1">
      <h4 class="m-0 text-xs font-normal text-muted">행동</h4>
      <p class="m-0 break-words text-base leading-7">{props.choice.action}</p>
    </div>
    <Show when={props.choice.cost}>
      {(cost) => (
        <div class="space-y-1">
          <h4 class="m-0 text-xs font-normal text-muted">비용·소요 턴</h4>
          <p class="m-0 text-sm font-mono tabular-nums">
            에너지 {cost().energy}
            {cost().timing === 'per-turn' ? ' / 턴' : ' / 1회'} · {cost().turns}턴
          </p>
        </div>
      )}
    </Show>
    <For each={OUTCOMES}>
      {(outcome) => (
        <Show when={props.choice[outcome.key]}>
          {(value) => (
            <div class="space-y-2 border-t border-line pt-4">
              <h4 class="m-0 text-xs font-normal text-muted">{outcome.name}</h4>
              <p class="m-0 whitespace-pre-wrap break-words text-base leading-7">
                {value().result}
              </p>
              <Show when={(value().effects?.length ?? 0) > 0}>
                <SStructureEffects effects={value().effects} />
              </Show>
            </div>
          )}
        </Show>
      )}
    </For>
  </section>
)
