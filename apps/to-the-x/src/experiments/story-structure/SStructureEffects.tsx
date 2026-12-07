import {For} from 'solid-js'
import {EFFECT_NAMES} from './catalog'
import type {StructureEffect} from './types'

export interface SStructureEffectsProps {
  readonly effects?: readonly StructureEffect[]
}

export const SStructureEffects = (props: SStructureEffectsProps) => (
  <ul class="m-0 flex list-none flex-wrap gap-x-4 gap-y-1 p-0 text-sm text-signal">
    <For each={props.effects}>
      {(effect) => (
        <li>
          {EFFECT_NAMES[effect.target]}{' '}
          <span class="font-mono tabular-nums">
            {effect.delta > 0 ? '+' : ''}
            {effect.delta}
          </span>
        </li>
      )}
    </For>
  </ul>
)
