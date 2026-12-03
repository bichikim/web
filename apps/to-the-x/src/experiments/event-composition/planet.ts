import {createNameGenerator} from '../../game/generation/names'
import {createRandom} from '../../game/generation/random'
import {PLANET_TYPES} from './catalog'
import {COMPOSITION_VERSION} from './limits'
import type {Choice, EventPlanet, PlaceId, PlanetKind} from './types'
const createPlanet = (seed: number, kind: Choice<PlanetKind>): EventPlanet => ({
  id: `experiment-planet-${seed}-${kind.id}`,
  kind: kind.id,
  kindName: kind.name,
  name: createNameGenerator(seed, `event-planet:${kind.id}:${COMPOSITION_VERSION}`)(0),
})
export const eventPlanet = (seed: number, place: PlaceId): EventPlanet | null => {
  switch (place) {
    case 'orbit': {
      const random = createRandom(seed, `event-planet:${COMPOSITION_VERSION}`)
      const kinds = [PLANET_TYPES.rocky, PLANET_TYPES.icy, PLANET_TYPES['gas-giant']]
      return createPlanet(seed, kinds[Math.floor(random() * kinds.length)])
    }
    case 'rocky':
    case 'icy':
    case 'gas-giant':
      return createPlanet(seed, PLANET_TYPES[place])
    case 'asteroids':
    case 'mothership':
      return null
    default: {
      const unexpected: never = place
      return unexpected
    }
  }
}
