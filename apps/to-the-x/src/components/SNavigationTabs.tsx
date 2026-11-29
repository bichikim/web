import {For} from 'solid-js'
import type {JSX} from '@solidjs/web'
import type {NavigationTab} from './use-navigation'
export type GameNavigationTab = NavigationTab | 'commanders'

export interface SNavigationTabsProps {
  /** Current navigation tab; omitted selects the system tab. */
  readonly tab?: GameNavigationTab
  /** Whether the mobile inspector replaces the map; omitted shows the map. */
  readonly information?: boolean
  /** Enables the bases tab when there is a base to inspect. */
  readonly baseAvailable?: boolean
  /** Requests a tab change; omitted makes the tab buttons read-only. */
  readonly onChange?: (tab: GameNavigationTab) => void
  /** Toggles the mobile inspector; omitted disables the toggle. */
  readonly onToggleInformation?: () => void
  readonly desktopInformation?: boolean
  readonly inspectorId?: string
  readonly onToggleDesktopInformation?: () => void
  readonly children?: JSX.Element
}
export const SNavigationTabs = (props: SNavigationTabsProps) => (
  <nav
    class={
      'col-start-1 row-start-1 flex min-h-10 min-w-0 items-center justify-between ' +
      'gap-1 border-b border-line px-2 sm:gap-2'
    }
    aria-label="보기 선택"
  >
    <div class="flex gap-0.5 sm:gap-1">
      <For
        each={
          [
            {id: 'galaxy', label: '성도'},
            {id: 'system', label: '항성계'},
            {id: 'base', label: '거점'},
            {id: 'commanders', label: '지휘관'},
          ] as const
        }
      >
        {(tab) => (
          <button
            class="s-choice min-h-8 whitespace-nowrap px-1 py-1 text-xs sm:px-3"
            aria-pressed={(props.tab ?? 'system') === tab.id ? 'true' : 'false'}
            disabled={props.onChange === undefined || (tab.id === 'base' && !props.baseAvailable)}
            onClick={() => props.onChange?.(tab.id)}
          >
            {tab.label}
          </button>
        )}
      </For>
    </div>
    <div class="flex gap-0.5 sm:gap-1">
      <button
        type="button"
        class="s-nav-action md:hidden"
        aria-pressed={props.information === true ? 'true' : 'false'}
        disabled={props.onToggleInformation === undefined || props.tab === 'commanders'}
        onClick={() => props.onToggleInformation?.()}
      >
        {props.information ? '지도' : '정보'}
      </button>
      <button
        type="button"
        class="s-nav-action hidden md:inline-flex"
        aria-controls={props.inspectorId}
        aria-expanded={(props.desktopInformation ?? true) ? 'true' : 'false'}
        disabled={props.onToggleDesktopInformation === undefined || props.tab === 'commanders'}
        onClick={() => props.onToggleDesktopInformation?.()}
      >
        정보
      </button>
      {props.children}
    </div>
  </nav>
)
