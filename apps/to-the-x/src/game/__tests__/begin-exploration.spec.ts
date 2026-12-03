import {createBeltGame} from './fixtures/asteroids'
import {describe, expect, it} from 'vitest'
import {beginExploration} from '../begin-exploration'
import {copyGame} from '../state'
import {decodeSave, encodeSave} from '../save'
const initial = createBeltGame()
const fresh = (chance: number) => {
  const state = copyGame(initial)
  const planet = state.planets.find((entry) => entry.id !== state.origin.planet)!
  planet.explorationChance = chance
  return {planet, state}
}
describe('beginExploration', () => {
  it('should pass an asteroid location to the story generator and retain its one-time event on reload', () => {
    const state = copyGame(initial)
    const belt = state.planets.find((planet) => planet.belt !== undefined)!
    belt.explorationChance = 1
    beginExploration(state, belt)
    expect(state.explorations![0]).toMatchObject({
      name: belt.name,
      place: 'asteroids',
      planet: belt.id,
    })
    const restored = decodeSave(encodeSave(state))!
    expect(restored).not.toBeNull()
    expect(restored.explorations).toEqual(state.explorations)
  })
  it('should persist a failed draw and never roll again after restart or reload', () => {
    const {planet, state} = fresh(0)
    beginExploration(state, planet)
    expect(planet.explorationRoll?.occurred).toBe(false)
    planet.explorationChance = 1
    beginExploration(state, planet)
    expect(state.explorations ?? []).toHaveLength(0)
    const restored = copyGame(decodeSave(encodeSave(state))!)
    beginExploration(restored, restored.planets.find((entry) => entry.id === planet.id)!)
    expect(restored.explorations ?? []).toHaveLength(0)
  })
  it('should create exactly one pending event with actual stock and preserve it across reload', () => {
    const {planet, state} = fresh(1)
    state.cargo.metal = 17
    beginExploration(state, planet)
    expect(state.explorations).toHaveLength(1)
    expect(state.explorations![0].state.kind).toBe('pending')
    expect(
      state.explorations![0].context.world.quantities.find((entry) => entry.id === 'stock:metal')
        ?.value,
    ).toBe(17)
    const restored = copyGame(decodeSave(encodeSave(state))!)
    beginExploration(restored, restored.planets.find((entry) => entry.id === planet.id)!)
    expect(restored.explorations).toEqual(state.explorations)
  })
})
