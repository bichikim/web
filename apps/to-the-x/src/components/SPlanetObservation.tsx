import {formatDailyRate} from '../game/journey-time'
import {buildingSpace} from '../game/facilities'
const COLONY_THRESHOLD = 0.9
import {BALANCE} from '../game/balance'
import {For, Show} from 'solid-js'
import {RESOURCE_NAMES} from '../game/catalog'
import {colonyOutput} from '../game/economy'
import {type Planet, SOURCE_IDS} from '../game/types'
export interface SPlanetObservationProps {
  readonly planet: Planet
  readonly homePlanet?: string
}
export const SPlanetObservation = (props: SPlanetObservationProps) => (
  <>
    <h2 class="m-0 text-xl font-normal text-paper">{props.planet.name}</h2>
    <p class="mb-2 mt-2 text-xs text-signal">
      종류:{' '}
      {props.planet.id === props.homePlanet ||
      (props.planet.colony && props.planet.habitat >= COLONY_THRESHOLD)
        ? '식민지'
        : props.planet.colony
          ? '준식민지'
          : '미정착 행성'}
    </p>
    <p class="mb-5 mt-2 text-xs text-signal">
      {props.planet.id === props.homePlanet
        ? '고향 · 출발 준비'
        : props.planet.colony
          ? '기반 운영 중'
          : props.planet.surveyed
            ? '현지 탐사 완료'
            : '원격 관측'}
    </p>
    <dl class="m-0 flex flex-col gap-3 text-sm">
      <div class="flex justify-between">
        <dt class="text-muted">거주 적합도</dt>
        <dd class="s-stat m-0">
          {Math.round(colonyOutput(props.planet).habitat * BALANCE.percent)}%
        </dd>
      </div>
      <Show when={props.planet.surveyed}>
        <div class="flex justify-between">
          <dt class="text-muted">지속 가능 기간</dt>
          <dd class="s-stat m-0">{props.planet.years.toLocaleString()}년</dd>
        </div>
      </Show>
      <Show when={props.planet.colony}>
        <div class="flex justify-between">
          <dt class="text-muted">정착 인원 / 최소</dt>
          <dd class="s-stat m-0">
            {props.planet.population} / {Math.ceil(BALANCE.colonyMinimum / props.planet.habitat)}
          </dd>
        </div>
        <div class="flex justify-between">
          <dt class="text-muted">개발 면적</dt>
          <dd class="s-stat m-0">
            {buildingSpace(props.planet)} / {props.planet.space}
          </dd>
        </div>
      </Show>
    </dl>
    <Show when={props.planet.surveyed}>
      <p class="s-label mb-3 mt-6">자원 매장량</p>
      <div class="grid grid-cols-2 gap-x-6 gap-y-3 text-sm">
        <For each={SOURCE_IDS}>
          {(resource) => (
            <div class="flex justify-between gap-2">
              <span class="text-muted">{RESOURCE_NAMES[resource]}</span>
              <span class="s-stat">{Math.floor(props.planet.deposits[resource])}</span>
            </div>
          )}
        </For>
      </div>
    </Show>
    <Show when={props.planet.colony}>
      <p class="mb-1 mt-5 text-sm text-signal">
        식량 생산 · {formatDailyRate(colonyOutput(props.planet).food)}
      </p>
      <p class="m-0 text-xs text-muted">
        기반 에너지 여유 {formatDailyRate(colonyOutput(props.planet).energy)} · 자연 식량 생산{' '}
        {formatDailyRate(props.planet.regeneration)}
      </p>
    </Show>
    <Show when={props.planet.surveyed && props.planet.drones !== 'none'}>
      <p class="text-sm text-amber">
        {props.planet.drones === 'sleeping'
          ? `잠든 드론 · 채집 에너지 ${formatDailyRate(BALANCE.droneThreshold)} 초과 시 감지`
          : '드론 활성화 · 함선 손상 위험'}
      </p>
    </Show>
  </>
)
