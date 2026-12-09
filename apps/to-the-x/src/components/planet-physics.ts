import type {Planet} from '../game/types'
import type {Reading} from './observation'

const SHORT_ORBIT = 0.01
const PLANET_KINDS = {
  'gas-giant': '가스 거성',
  'ice-giant': '얼음 거성',
  icy: '얼음형 행성',
  rocky: '암석형 행성',
} as const
const physicalValue = (value: number) =>
  value < SHORT_ORBIT ? value.toPrecision(2) : value.toFixed(2)

/** Existing physical readings, with planetcentric orbit values for a moon. */
export const planetPhysics = (planet: Planet): readonly Reading[] => {
  const {formation, satellite} = planet
  if (formation === null) {
    return []
  }
  return [
    {
      label: '천체 유형',
      value:
        satellite === undefined
          ? formation.surface === 'lava'
            ? '용암 행성'
            : PLANET_KINDS[formation.kind]
          : '위성',
    },
    {label: '궤도 거리', value: `${physicalValue(satellite?.orbit ?? formation.orbit)} AU`},
    {label: '공전 주기', value: `${physicalValue(satellite?.period ?? formation.period)}년`},
    {label: '질량', value: `${physicalValue(formation.mass)} 지구 질량`},
    {label: '반지름', value: `${physicalValue(formation.radius)} 지구 반지름`},
    {label: '평형 온도', value: `${Math.round(formation.temperature)} K`},
  ]
}
