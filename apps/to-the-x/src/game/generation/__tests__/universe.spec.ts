/** @vitest-environment node */
import {describe, expect, it, vi} from 'vitest'
import {generateSystem} from '../universe'
import {generateStar} from '../star'
import {createRandom} from '../random'
import * as resources from '../resources'
import {createDisk} from '../protoplanetary-disk'
import {generatePlanetaryDisk} from '../planetary-disk'
import {planetaryHosts} from '../planetary-hosts'
const generateUniverse = (seed: number) => {
  const systems = ['s-0', 's-1', 's-2', 's-3'].map((id) => generateSystem(seed, id))
  return {
    planets: systems.flatMap((system) => system.planets),
    stars: systems.map((system) => system.star),
  }
}

describe('generateSystem', () => {
  it('should exclude the phase-unstable outer moon while retaining the inner family', () => {
    const {planets} = generateSystem(731, 's-2nv')
    const moons = planets.filter((planet) => planet.satellite?.parent === 's-2nv-2')
    expect(moons.map((moon) => moon.id)).toEqual([
      's-2nv-2-moon-1',
      's-2nv-2-moon-2',
      's-2nv-2-moon-3',
      's-2nv-2-moon-4',
    ])
  })
  it.each([0, 1, 17, 731, 732])(
    'should generate only single stars or a shared-centre binary/triple for seed %s',
    (seed) => {
      for (let index = 0; index < 24; index += 1) {
        const world = generateSystem(seed, `s-${index.toString(36)}`)
        expect(world.star.companions?.length ?? 0).toBeLessThanOrEqual(2)
        if ((world.star.companions?.length ?? 0) > 0) {
          expect(createDisk(seed, world.star).mass).toBeGreaterThan(world.star.mass)
        }
        expect(world.planets.every((planet) => planet.host === undefined)).toBe(true)
      }
    },
  )
  it('should retain both singles and shared-centre close binaries', () => {
    const systems = Array.from({length: 64}, (_, index) =>
      generateSystem(731, `s-${index.toString(36)}`),
    )
    expect(systems.some((world) => world.star.companions?.length === 0)).toBe(true)
    expect(
      systems.some(
        (world) =>
          world.star.companions?.length === 1 && createDisk(731, world.star).mass > world.star.mass,
      ),
    ).toBe(true)
  })

  it.each(['s-73', 's-fc'])(
    'should not recreate expelled solids as moons or belts after a fully spent disk: %s',
    (system) => {
      const world = generateSystem(731, system, generateStar(system, createRandom(731, system)))
      const formed = generatePlanetaryDisk(731, world.star, createDisk(731, world.star))
      expect(formed.remainingSolids).toBe(0)
      expect(
        world.planets.filter(
          (planet) => planet.satellite !== undefined || planet.belt !== undefined,
        ),
      ).toEqual([])
    },
  )
  it('should actually generate migrated lava worlds whose rocky surfaces exceed the melting threshold', () => {
    const worlds = Array.from({length: 256}, (_, seed) => generateSystem(seed, 'sample'))
    const lava = worlds
      .flatMap((world) => world.planets)
      .filter((planet) => planet.satellite === undefined && planet.formation?.surface === 'lava')
    expect(lava.length).toBeGreaterThan(0)
    for (const planet of lava) {
      const orbit = planet.formation!
      expect(orbit.kind).toBe('rocky')
      expect(orbit.substellarTemperature).toBeGreaterThanOrEqual(1500)
      expect(orbit.orbit).toBeLessThan(orbit.initialOrbit!)
      expect(planet.deposits.food).toBe(0)
    }
  })
  it('should keep physical systems unchanged when resource balance or biosphere chance changes', () => {
    const original = resources.generateResources
    const baseline = generateSystem(42, 'sample')
    const spy = vi.spyOn(resources, 'generateResources').mockImplementation((options) =>
      original({
        ...options,
        balance: {
          ...resources.RESOURCE_BALANCE,
          biosphereChance: 0,
          scale: {'energy-source': 100, food: 100, metal: 100},
        },
      }),
    )
    try {
      const richer = generateSystem(42, 'sample')
      expect(richer.star).toEqual(baseline.star)
      expect(richer.planets.map((planet) => planet.formation)).toEqual(
        baseline.planets.map((planet) => planet.formation),
      )
      expect(richer.planets.map((planet) => planet.deposits)).not.toEqual(
        baseline.planets.map((planet) => planet.deposits),
      )
    } finally {
      spy.mockRestore()
    }
  })
  it('should reproduce a universe from its seed and vary it for another seed', () => {
    const first = generateUniverse(731)
    expect(generateUniverse(731)).toEqual(first)
    expect(generateUniverse(732)).not.toEqual(first)
    expect(new Set(first.planets.map((planet) => planet.id)).size).toBe(first.planets.length)
  })

  it.each([0, 1, 17, 731, 732, 2147483647, 4294967295])(
    'should generate ordered noncrossing orbits within each host disk budget for seed %s',
    (seed) => {
      const universe = generateUniverse(seed)
      expect(universe.stars).toHaveLength(4)
      const hosts = universe.stars.flatMap((star) =>
        planetaryHosts(seed, star).map((host) => ({...host, system: star.system})),
      )
      for (const host of hosts) {
        const planets = universe.planets.filter(
          (planet) =>
            planet.system === host.system &&
            planet.host === host.id &&
            planet.belt === undefined &&
            planet.satellite === undefined,
        )
        const bodies = universe.planets.filter(
          (planet) => planet.system === host.system && planet.host === host.id,
        )
        expect(
          bodies.reduce((sum, planet) => sum + (planet.formation?.mass ?? 0), 0),
        ).toBeLessThanOrEqual(host.star.diskMass)
        const solids = bodies.reduce(
          (sum, planet) =>
            sum + (planet.belt?.mass ?? planet.formation?.coreMass ?? planet.formation?.mass ?? 0),
          0,
        )
        expect(solids).toBeLessThanOrEqual(host.disk.solids + 1e-8)
        for (const [index, planet] of planets.entries()) {
          const orbit = planet.formation!
          expect(orbit.mass).toBeGreaterThan(0)
          expect(orbit.period).toBeCloseTo(
            Math.sqrt(orbit.orbit ** 3 / (orbit.hostMass ?? host.disk.mass)),
            8,
          )
          expect(orbit.temperature).toBeGreaterThan(0)
          expect(planet.habitat).toBeGreaterThan(0)
          expect(planet.habitat).toBeLessThanOrEqual(1)
          if (index > 0) {
            const inner = planets[index - 1].formation!
            expect(orbit.orbit * (1 - orbit.eccentricity)).toBeGreaterThan(
              inner.orbit * (1 + inner.eccentricity),
            )
            expect(orbit.temperature).toBeLessThan(inner.temperature)
          }
          if (orbit.kind === 'gas-giant' || orbit.kind === 'ice-giant') {
            expect(planet.deposits.food).toBe(0)
            expect(planet.maxSpace).toBe(0)
          }
        }
      }
    },
  )

  it('should allow planetless disks and variable multiplicity without forcing a temperate orbit', () => {
    const systems = Array.from({length: 128}, (_, seed) => generateSystem(seed, 'sample'))
    const counts = systems.map(
      (system) => system.planets.filter((planet) => planet.belt === undefined).length,
    )
    expect(counts).toContain(0)
    expect(new Set(counts).size).toBeGreaterThan(5)
    expect(Math.max(...counts)).toBeGreaterThan(8)
    const temperate = systems.filter(({star, planets}) =>
      planets.some(
        (planet) =>
          planet.formation !== null &&
          Math.abs(planet.formation.orbit / Math.sqrt(star.luminosity) - 1) < 1e-10,
      ),
    )
    expect(temperate).toHaveLength(0)
  })

  it('should create diverse stellar and planetary environments across seeds', () => {
    const universes = Array.from({length: 256}, (_, seed) => generateUniverse(seed))
    expect(
      new Set(universes.flatMap((world) => world.stars.map((star) => star.spectral))).size,
    ).toBeGreaterThan(2)
    const kinds = new Set(
      universes.flatMap((world) =>
        world.planets
          .filter((planet) => planet.belt === undefined)
          .map((planet) => planet.formation!.kind),
      ),
    )
    expect(kinds).toEqual(new Set(['rocky', 'icy', 'gas-giant', 'ice-giant']))
  })
})
