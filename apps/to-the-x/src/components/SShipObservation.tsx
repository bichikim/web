import {mothershipName} from '../game/mothership-fleet'
import {BALANCE} from '../game/balance'
import {Show} from 'solid-js'
import {MODULES, RESOURCE_NAMES} from '../game/catalog'
import {constructionName} from '../game/orders'
import {moduleSpace} from '../game/state'
import type {GameState, ModuleId} from '../game/types'
export interface SShipObservationProps {
  readonly state: GameState
  readonly selection: string
}
export const SShipObservation = (props: SShipObservationProps) => {
  const module = () => (props.selection in MODULES ? MODULES[props.selection as ModuleId] : null)
  return (
    <Show
      when={props.state.mothership.kind === 'ready'}
      fallback={
        <>
          <h2 class="m-0 text-xl font-normal">고향 건조소</h2>
          <p class="mt-3 text-sm text-muted">
            {props.state.mothership.kind === 'building'
              ? `모함 건조 중 · ${props.state.mothership.progress}/${props.state.mothership.required}`
              : '모함 미건조'}
          </p>
          <p class="text-sm leading-relaxed text-muted">
            모함을 완공한 뒤 인원과 물자를 실을 수 있다.
          </p>
        </>
      }
    >
      <h2 class="m-0 text-xl font-normal">{module()?.name ?? mothershipName(props.state)}</h2>
      <p class="mt-3 text-sm leading-relaxed text-muted">
        {module()?.description ??
          '중공 축을 둘러싼 회전 거주 링. 원통 구간을 이어 공간을 확장한다.'}
      </p>
      <dl class="m-0 flex flex-col gap-3 text-sm">
        <div class="flex justify-between">
          <dt class="text-muted">구간 / 모듈 공간</dt>
          <dd class="s-stat m-0">
            {props.state.sections} / {moduleSpace(props.state)}:
            {props.state.sections * BALANCE.moduleSectionSpace}
          </dd>
        </div>
        <div class="flex justify-between">
          <dt class="text-muted">선체 / 장갑</dt>
          <dd class="s-stat m-0">
            {Math.round(props.state.hull)} / {Math.round(props.state.armor)}
          </dd>
        </div>
        <div class="flex justify-between">
          <dt class="text-muted">보호막</dt>
          <dd class="s-stat m-0">{props.state.shields}</dd>
        </div>
        <div class="flex justify-between">
          <dt class="text-muted">발전 / 필수 소비</dt>
          <dd class="s-stat m-0">
            {props.state.generated} / {props.state.upkeep}
          </dd>
        </div>
        <div class="flex justify-between">
          <dt class="text-muted">에너지 비축 한도</dt>
          <dd class="s-stat m-0">{props.state.modules.battery * BALANCE.batteryCapacity}</dd>
        </div>
      </dl>
      <Show when={props.state.construction}>
        {(construction) => (
          <p class="mt-5 text-sm text-signal">
            {constructionName(construction().module)} · {construction().progress}/
            {construction().required}
          </p>
        )}
      </Show>
      <Show when={props.state.disabled.length > 0}>
        <p class="text-sm text-amber">
          전력 중단: {props.state.disabled.map((id) => MODULES[id].name).join(', ')}
        </p>
      </Show>
      <Show when={module()}>
        {(selected) => (
          <p class="text-sm text-muted">
            설치 재료 ·{' '}
            {Object.entries(selected().cost)
              .map(([id, value]) => `${RESOURCE_NAMES[id as keyof typeof RESOURCE_NAMES]} ${value}`)
              .join(' / ')}
          </p>
        )}
      </Show>
    </Show>
  )
}
