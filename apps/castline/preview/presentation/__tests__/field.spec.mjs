import {Group, Mesh, Scene} from 'three'
import {describe, expect, it} from 'vitest'
import {createDuel, resolvePhase} from '../../duel/resolve-phase'
import {createField} from '../field.mjs'

function board(order) {
  const result = resolvePhase(createDuel(), order, null)
  if (!result.ok) {
    throw new Error(result.message)
  }
  return result.duel
}

describe('createField', () => {
  it('should replace a replay summon with the live model when match-local IDs collide', () => {
    const replay = board({args: ['self'], id: 'summon-dragon'})
    const live = board({args: ['self', 'front'], id: 'summon-boulder'})
    expect(replay.summons[0].id).toBe(live.summons[0].id)
    const scene = new Scene()
    const draw = createField(scene)

    draw(replay, 0)
    const dragon = scene.children.at(-1)
    expect(dragon).toBeInstanceOf(Group)

    draw(live, 0)
    const boulder = scene.children.at(-1)
    expect(scene.children).not.toContain(dragon)
    expect(boulder).toBeInstanceOf(Mesh)
    expect(boulder).toMatchObject({geometry: {type: 'DodecahedronGeometry'}})
  })
})
