import {FACILITIES, PROFESSION_NAMES} from '../game/catalog'
import type {Building} from '../game/types'
import type {Reading} from './observation'

const FORMAT = new Intl.NumberFormat('ko-KR', {maximumFractionDigits: 2})
const assignedFacilityPersonnel = (building: Building): Reading => {
  const {personnel, profession} = FACILITIES[building.kind]
  return {
    label: `배치된 ${PROFESSION_NAMES[profession]}`,
    value: `${FORMAT.format(building.staff)} / ${FORMAT.format(personnel)}`,
  }
}
export const facilityPersonnel = (building: Building): readonly Reading[] => [
  assignedFacilityPersonnel(building),
]
