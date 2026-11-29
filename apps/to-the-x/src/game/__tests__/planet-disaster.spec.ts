import {expect, it} from 'vitest'
import {createGame} from '../create'
import {resolveTurn} from '../resolve-turn'
import {decodeSave, encodeSave} from '../save'
import {collapseFoodCapacity} from '../planet-disaster'
import {homeRuptured} from '../home-ruptured'

it('should reduce the home food source to zero on turn 20 without destroying the colony', () => {
  const initial = createGame({cause: 'collapse', seed: 731})
  const [home] = initial.planets
  const effect = home.disaster!
  expect(effect.kind).toBe('collapse')
  if (effect.kind !== 'collapse') {
    return
  }
  expect(home.destroyAtTurn).toBeUndefined()
  expect(effect.triggersAtTurn).toBe(20)
  expect(resolveTurn(initial).state.planets[0].naturalFood?.capacity).toBe(
    collapseFoodCapacity(effect, 1),
  )
  expect(collapseFoodCapacity(effect, 19)).toBeGreaterThan(0)
  const resolved = resolveTurn({...initial, turn: 20}).state
  expect(resolved.planets[0]).toMatchObject({
    colony: true,
    deposits: {food: 0},
    naturalFood: {capacity: 0},
    sources: {food: 0},
    warehouse: {food: 0},
  })
  expect(resolved.planets[0].buildings).not.toHaveLength(0)
  expect(resolved.planets[0].population).toBeGreaterThan(0)
  expect(resolved.planets[0].statusEffects).toContain('fear-of-extinction')
  expect(homeRuptured(resolved)).toBe(false)
  expect(decodeSave(encodeSave(resolved))?.planets[0].disaster).toEqual(effect)
})

it('should erase the home inhabitants and facilities when the stellar flare fires', () => {
  const initial = createGame({cause: 'flare', seed: 731})
  expect(resolveTurn({...initial, turn: 9}).state.planets[0].buildings).not.toHaveLength(0)
  const resolved = resolveTurn({...initial, turn: 10}).state
  expect(resolved.planets[0]).toMatchObject({
    buildings: [],
    colony: false,
    population: 0,
    space: 0,
  })
  expect(resolved.planets[0].statusEffects).toContain('fear-of-extinction')
  expect(homeRuptured(resolved)).toBe(true)
})
