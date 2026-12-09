import {describe, expect, it} from 'vitest'
import {parseAppPage} from '../app-page'

describe('parseAppPage', () => {
  it('should keep experiments separate from the encyclopedia and the game', () => {
    expect(parseAppPage('#/experiments')).toEqual({kind: 'experiments', location: {kind: 'index'}})
    expect(parseAppPage('#/experiments/event-composition')).toEqual({
      kind: 'experiments',
      location: {id: 'event-composition', kind: 'experiment'},
    })
    expect(parseAppPage('#/encyclopedia/events/presets')).toEqual({
      kind: 'encyclopedia',
      location: {section: 'events', topic: 'presets'},
    })
    expect(parseAppPage('#')).toEqual({kind: 'game'})
  })
  it('should preserve existing encyclopedia route aliases', () => {
    expect(parseAppPage('#/facilities/farm')).toEqual({
      kind: 'encyclopedia',
      location: {building: null, kind: 'farm', planet: null, section: 'facilities'},
    })
    expect(parseAppPage('#/encyclopedia/colony/water')).toEqual({
      kind: 'encyclopedia',
      location: {section: 'colony', topic: 'food'},
    })
  })
})
