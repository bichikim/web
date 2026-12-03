import {For, Match, Switch} from 'solid-js'
import type {GameState} from '../game/types'
import type {EncyclopediaLocation} from './encyclopedia-location'
import {SEncyclopediaTopics} from './SEncyclopediaTopics'
import {SFacilityCatalog} from './SFacilityCatalog'
import {SModuleCatalog} from './SModuleCatalog'
const SECTIONS = [
  {href: '#/encyclopedia/facilities', id: 'facilities', name: '시설 목록'},
  {href: '#/encyclopedia/modules', id: 'modules', name: '모함'},
  {href: '#/encyclopedia/colony', id: 'colony', name: '기본 개념'},
  {href: '#/encyclopedia/events', id: 'events', name: '이벤트'},
  {href: '#/encyclopedia/effects', id: 'effects', name: '버프·디버프'},
] as const
export interface SEncyclopediaProps {
  readonly location: EncyclopediaLocation
  readonly state?: GameState | null
}
export const SEncyclopedia = (props: SEncyclopediaProps) => (
  <main class="flex h-dvh min-h-0 flex-col overflow-hidden" aria-label="백과사전">
    <header class="flex h-11 shrink-0 items-center justify-between gap-3 border-b border-line px-3">
      <h1 class="m-0 text-base font-medium">백과사전</h1>
      <div class="flex gap-2">
        <a href="#/experiments" class="s-button min-h-8 px-3 py-1 text-xs">
          실험
        </a>
        <a href="#" class="s-button min-h-8 px-3 py-1 text-xs">
          {props.state === null || props.state === undefined ? '입장으로' : '게임으로'}
        </a>
      </div>
    </header>
    <nav
      class="flex shrink-0 gap-1 overflow-x-auto overscroll-x-contain border-b border-line px-2 py-1"
      aria-label="백과사전 분류"
    >
      <For each={SECTIONS}>
        {(section) => (
          <a
            class={[
              's-button min-h-8 shrink-0 px-3 py-1 text-xs no-underline',
              {
                'bg-panel': props.location.section === section.id,
                'border-signal': props.location.section === section.id,
                'text-signal': props.location.section === section.id,
              },
            ]}
            href={section.href}
            aria-current={props.location.section === section.id ? 'page' : undefined}
          >
            {section.name}
          </a>
        )}
      </For>
    </nav>
    <Switch>
      <Match when={props.location.section === 'facilities' ? props.location : null}>
        {(location) => <SFacilityCatalog location={location()} state={props.state ?? null} />}
      </Match>
      <Match when={props.location.section === 'modules' ? props.location : null}>
        {(location) => <SModuleCatalog kind={location().kind} />}
      </Match>
      <Match
        when={
          props.location.section !== 'facilities' && props.location.section !== 'modules'
            ? props.location
            : null
        }
      >
        {(location) => (
          <SEncyclopediaTopics section={location().section} topic={location().topic} />
        )}
      </Match>
    </Switch>
  </main>
)
