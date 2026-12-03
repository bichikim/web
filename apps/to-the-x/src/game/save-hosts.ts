import type {Planet, Star} from './types'
interface HostWorld {
  readonly planets: readonly Pick<Planet, 'host' | 'system'>[]
  readonly stars?: readonly Star[]
}
/** Legacy unassigned bodies remain valid; explicit hosts must belong to the saved system. */
export const validSavedHosts = (world: HostWorld): boolean => {
  const hosts = new Map(
    (world.stars ?? []).map((star) => [
      star.system,
      new Set([`star:${star.system}`, ...(star.companions ?? []).map((body) => body.id)]),
    ]),
  )
  return world.planets.every(
    (body) => body.host === undefined || hosts.get(body.system)?.has(body.host) === true,
  )
}
