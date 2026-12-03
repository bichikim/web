import {cx} from 'class-variance-authority'
import {createMemo, For, Show} from 'solid-js'
import {resourceChanges} from '../game/resource-changes'
import {SResourceChange} from './SResourceChange'
import {SResourceMenu} from './SResourceMenu'
import {resourceSources} from '../game/resource-sources'
import {RESOURCE_NAMES} from '../game/catalog'
import {
  availableResourcePopulation,
  chiefResourceAnchor,
  resourceAccess,
  resourceStock,
} from '../game/resource-access'
import {totalPopulation} from '../game/state'
import {type GameState, RESOURCE_IDS} from '../game/types'
import {journeyDayNumber} from '../game/journey-time'
export interface SFlightHeaderProps {
  readonly planned: GameState
  readonly monthDay?: number
  readonly timeOfDay?: string
  readonly paused?: boolean
  readonly clockBusy?: boolean
  readonly onPauseChange?: (paused: boolean) => void
  /** Opens a resource origin in its map view regardless of supply range; omitted disables selection. */
  readonly onLocate?: (id: string) => void
}
export const SFlightHeader = (props: SFlightHeaderProps) => {
  const anchor = createMemo(() => chiefResourceAnchor(props.planned))
  const access = createMemo(() => resourceAccess(props.planned, anchor()))
  const changes = createMemo(() => resourceChanges(props.planned, anchor()))
  const energySources = createMemo(() => resourceSources(props.planned, 'energy', access()))
  const energyGeneration = () =>
    energySources().find(({id}) => id === access().energySite)?.production ?? 0
  const paused = () => props.paused === true
  const action = () => (paused() ? '재생' : '일시정지')
  const handleClock = () => props.onPauseChange?.(!paused())
  return (
    <header class="shrink-0 border-b border-line">
      <div
        class={cx(
          'grid grid-cols-[repeat(3,minmax(0,1fr))_minmax(max-content,1fr)]',
          'gap-x-1 px-2 py-0.5 text-[0.6875rem] sm:gap-x-3 sm:px-3 sm:text-xs',
        )}
        aria-label={access().aboard ? '모함 자원' : '거점 자원'}
      >
        <For each={RESOURCE_IDS.filter((resource) => resource !== 'energy-source')}>
          {(resource) => (
            <div class="min-w-0">
              <SResourceMenu
                label={RESOURCE_NAMES[resource]}
                sources={resourceSources(props.planned, resource, access())}
                disabled={resource === 'rare'}
                onLocate={props.onLocate}
              >
                <span class="whitespace-nowrap text-muted">{RESOURCE_NAMES[resource]}</span>
                <span class="s-stat">{Math.floor(resourceStock(access(), resource))}</span>
                <SResourceChange value={changes()[resource]} />
              </SResourceMenu>
            </div>
          )}
        </For>
        <div class="min-w-0">
          <SResourceMenu
            label="인구"
            sources={resourceSources(props.planned, 'population', access())}
            onLocate={props.onLocate}
          >
            <span class="text-muted">인구</span>
            <span class="s-stat">
              {availableResourcePopulation(access())} / {totalPopulation(props.planned)}
            </span>
            <SResourceChange value={changes().population} />
          </SResourceMenu>
        </div>
        <div class="min-w-0">
          <SResourceMenu label="에너지" sources={energySources()} onLocate={props.onLocate}>
            <span class="text-muted">에너지</span>
            <strong class="s-stat text-signal" data-testid="energy">
              {Math.floor(access().energy)}
            </strong>
            <SResourceChange value={energyGeneration()} />
          </SResourceMenu>
        </div>
        <div class="flex min-w-0 items-center justify-self-end gap-1">
          <span class="s-stat whitespace-nowrap" data-testid="turn">
            여정 {journeyDayNumber(props.planned.turn, props.monthDay)}일째
          </span>
          <Show when={props.timeOfDay}>
            {(time) => (
              <time class="s-stat whitespace-nowrap" datetime={time()}>
                {time()}
              </time>
            )}
          </Show>
          <Show when={props.onPauseChange && props.planned.phase !== 'lost'}>
            <button
              type="button"
              class="s-button h-8 min-h-0 w-8 shrink-0 border-0! p-0 text-xs"
              disabled={props.clockBusy}
              aria-label={action()}
              title={action()}
              onClick={handleClock}
            >
              <span aria-hidden="true">{paused() ? '▶' : 'Ⅱ'}</span>
            </button>
          </Show>
        </div>
      </div>
    </header>
  )
}
