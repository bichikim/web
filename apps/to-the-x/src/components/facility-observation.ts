import {facilityHref} from './encyclopedia-location'
import {facilityPersonnel} from './facility-personnel'
import {facilityDisplayName, facilityStatus} from '../game/facilities'
import {facilityHost, siteBuildings} from '../game/orbital-station'
import type {Building, GameState, Planet} from '../game/types'
import type {Observation, Reading} from './observation'

const facilityReading = (planet: Planet, building: Building): Reading => ({
  href: facilityHref(
    planet.surveyed
      ? {building: building.id, kind: building.kind, planet: planet.id}
      : {kind: building.kind},
  ),
  label: facilityDisplayName(building),
  value: planet.surveyed ? `Lv${building.level} · ${facilityStatus(planet, building)}` : '관측됨',
})
export const siteFacilityReadings = (planet: Planet, target: string): readonly Reading[] =>
  siteBuildings(planet, target).map((building) => ({
    ...facilityReading(planet, building),
    detail: planet.surveyed
      ? facilityPersonnel(building)
          .map((entry) => `${entry.label} ${entry.value}`)
          .join(' · ')
      : undefined,
    facilityId: planet.colony ? building.id : undefined,
  }))
export const facilityObservation = (
  state: GameState,
  planetId: string,
  buildingId: string,
): Observation | undefined => {
  const planet = facilityHost(state, planetId)
  const building =
    planet === undefined
      ? undefined
      : siteBuildings(planet, planetId).find((entry) => entry.id === buildingId)
  if (planet === undefined || building === undefined) {
    return undefined
  }
  const reading = facilityReading(planet, building)
  const personnel = planet.surveyed ? facilityPersonnel(building) : []
  return {rows: [reading, ...personnel], title: reading.label}
}
