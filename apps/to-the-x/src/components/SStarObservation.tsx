import {galaxyCatalog} from '../game/generation/galaxy'
import {Show} from 'solid-js'
import {CAUSES} from '../game/catalog'
import type {GameState, SystemId} from '../game/types'

export interface SStarObservationProps {
  readonly state: GameState
  readonly system: SystemId
}
export const SStarObservation = (props: SStarObservationProps) => {
  const system = () => galaxyCatalog(props.state).byId.get(props.system)
  const planets = () => props.state.planets.filter((planet) => planet.system === props.system)
  return (
    <>
      <h2 class="m-0 text-xl font-normal">{system()?.name} 항성</h2>
      <p class="mb-5 mt-2 text-xs text-signal">종류: 항성</p>
      <dl class="m-0 flex flex-col gap-3 text-sm">
        <div class="flex justify-between">
          <dt class="text-muted">소속 항성계</dt>
          <dd class="m-0">{system()?.name}</dd>
        </div>
        <div class="flex justify-between">
          <dt class="text-muted">관측 행성</dt>
          <dd class="s-stat m-0">{planets().length}개</dd>
        </div>
        <div class="flex justify-between">
          <dt class="text-muted">항성광 발전</dt>
          <dd class="m-0">일반 공간에서 이용 가능</dd>
        </div>
      </dl>
      <p class="text-sm leading-relaxed text-muted">
        워프 중에는 이 항성의 빛을 발전에 이용할 수 없다.
      </p>
    </>
  )
}
