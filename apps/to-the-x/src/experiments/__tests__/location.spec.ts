import {describe, expect, it} from 'vitest'
import {parseExperimentLocation} from '../location'

describe('parseExperimentLocation', () => {
  it('should distinguish the experiment index and each named experiment', () => {
    expect(parseExperimentLocation('#/experiments')).toEqual({kind: 'index'})
    expect(parseExperimentLocation('#/experiments/')).toEqual({kind: 'index'})
    expect(parseExperimentLocation('#/experiments/event-composition')).toEqual({
      id: 'event-composition',
      kind: 'experiment',
    })
    expect(parseExperimentLocation('#/experiments/unknown')).toEqual({kind: 'index'})
    expect(parseExperimentLocation('#/experiments/story-structure')).toEqual({
      id: 'story-structure',
      kind: 'experiment',
    })
    expect(parseExperimentLocation('#/experiments/design-system')).toEqual({
      id: 'design-system',
      kind: 'experiment',
    })
    expect(parseExperimentLocation('#/experiments/event-composition/unknown')).toEqual({
      kind: 'index',
    })
  })
  it('should leave game and encyclopedia paths alone', () => {
    expect(parseExperimentLocation('#')).toBeNull()
    expect(parseExperimentLocation('#/encyclopedia/events')).toBeNull()
    expect(parseExperimentLocation('#/experiments-other')).toBeNull()
  })
})
