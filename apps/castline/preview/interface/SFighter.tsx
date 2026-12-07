import {For, Show} from 'solid-js'
import {ELEMENT_NAMES, MAX_HP} from '../duel/catalog'
import {ELEMENTS, type Fighter} from '../duel/types'
import {smallLabel} from './styles'

interface SFighterProps {
  readonly title: string
  readonly fighter: Fighter
}

export function SFighter(props: SFighterProps) {
  const cool = () => props.fighter.id === 'wizard'
  const resources = () => ELEMENTS.filter((element) => props.fighter.mana[element] > 0)
  return (
    <section aria-label={props.title} class="min-w-0 flex-1 py-3">
      <div class="mb-2 flex flex-wrap items-baseline justify-between gap-x-2 gap-y-1">
        <strong class={['text-sm', cool() ? 'text-[#adf3db]' : 'text-[#ffc997]']}>
          {props.title}
        </strong>
        <span class="text-sm font-semibold tabular-nums">
          HP {props.fighter.hp}
          <span class="text-[#98a5aa]"> / {MAX_HP}</span>
        </span>
      </div>
      <progress
        aria-label={`${props.title} 체력`}
        class={['block h-1.5 w-full', cool() ? 'accent-[#9be7cc]' : 'accent-[#ed9e6b]']}
        max={MAX_HP}
        value={props.fighter.hp}
      />
      <div class="mt-2 flex flex-wrap gap-x-2 gap-y-1 text-xs tabular-nums">
        <span class="font-semibold text-[#c7d5e3]">마나 {props.fighter.mana.mana}</span>
        <For each={resources()}>
          {(element) => (
            <span class={smallLabel}>
              {ELEMENT_NAMES[element]} {props.fighter.mana[element]}
            </span>
          )}
        </For>
        <Show when={props.fighter.airborne}>
          <span class="text-[#b9e3fd]">공중 {props.fighter.airborne}턴</span>
        </Show>
        <Show when={props.fighter.ward}>
          <span class="text-[#c5d8d3]">지속 보호막 {props.fighter.ward}턴</span>
        </Show>
        <Show when={props.fighter.burn}>
          <span class="text-[#ffc199]">화상 {props.fighter.burn}턴</span>
        </Show>
      </div>
    </section>
  )
}
