import type {EventBrief, SceneContext} from './types'

export const createSceneContext = (
  event: Pick<EventBrief, 'place' | 'locationName' | 'planet'>,
): SceneContext => {
  const common = {name: event.locationName, place: event.place.id, planet: event.planet}
  switch (event.place.id) {
    case 'rocky':
    case 'icy':
      return {
        ...common,
        boundary: '사건의 대상과 작업은 해당 행성의 표면·지하에 위치함.',
        domain: 'surface-or-subsurface',
        planetRole: 'scene-body',
      }
    case 'gas-giant':
      return {
        ...common,
        boundary: '사건의 대상과 작업은 가스 거성의 대기층에 위치함. 고체 지표를 가정하지 않음.',
        domain: 'planet-atmosphere',
        planetRole: 'scene-body',
      }
    case 'orbit':
      return {
        ...common,
        boundary:
          '사건의 대상과 작업은 궤도 공간에 위치함. 모행성은 위치 기준이며 그 지표·지하 환경이 현재 작업 장소는 아님.',
        domain: 'orbital-space',
        name: `${event.locationName} 궤도`,
        planetRole: 'reference-body',
      }
    case 'asteroids':
      return {
        ...common,
        boundary: '사건의 대상과 작업은 소행성대의 천체·주변 공간에 위치함.',
        domain: 'asteroid-field',
        planet: null,
        planetRole: 'none',
      }
    case 'mothership':
      return {
        ...common,
        boundary: '사건의 대상과 작업은 해당 모함 내부의 구획에 위치함.',
        domain: 'mothership-interior',
        planet: null,
        planetRole: 'none',
      }
  }
}
