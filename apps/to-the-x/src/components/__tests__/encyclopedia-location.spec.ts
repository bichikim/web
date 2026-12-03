/** @vitest-environment jsdom */
import {describe, expect, it} from 'vitest'
import {encyclopediaHref, facilityHref, parseEncyclopediaLocation} from '../encyclopedia-location'

describe('encyclopedia location', () => {
  it('should open the mothership definition at the module section root', () => {
    const overview = {kind: null, section: 'modules'} as const
    expect(parseEncyclopediaLocation('#/encyclopedia/modules')).toEqual(overview)
    expect(parseEncyclopediaLocation('#/encyclopedia/modules/overview')).toEqual(overview)
    expect(encyclopediaHref(overview)).toBe('#/encyclopedia/modules')
  })

  it('should route every module separately from ground facilities and redirect retired facility links', () => {
    expect(parseEncyclopediaLocation('#/encyclopedia/modules/solar')).toEqual({
      kind: 'solar',
      section: 'modules',
    })
    expect(encyclopediaHref({kind: 'habitat', section: 'modules'})).toBe(
      '#/encyclopedia/modules/habitat',
    )
    expect(parseEncyclopediaLocation('#/encyclopedia/facilities/habitat')).toEqual({
      section: 'colony',
      topic: 'habitat',
    })
    expect(parseEncyclopediaLocation('#/facilities/academy')).toEqual({
      section: 'colony',
      topic: 'crew',
    })
  })
  it('should open status effects in their own section and preserve the old deep link', () => {
    const expected = {section: 'effects', topic: 'overview'}
    expect(parseEncyclopediaLocation('#/encyclopedia/effects')).toEqual(expected)
    expect(parseEncyclopediaLocation('#/encyclopedia/effects/overview')).toEqual(expected)
    expect(parseEncyclopediaLocation('#/encyclopedia/colony/buffs-debuffs')).toEqual(expected)
    expect(encyclopediaHref({section: 'effects', topic: 'overview'})).toBe(
      '#/encyclopedia/effects/overview',
    )
  })
  it('should deep link to the individual extinction fear article', () => {
    const location = parseEncyclopediaLocation('#/encyclopedia/effects/fear-of-extinction')
    expect(location).toEqual({section: 'effects', topic: 'fear-of-extinction'})
    expect(encyclopediaHref({section: 'effects', topic: 'fear-of-extinction'})).toBe(
      '#/encyclopedia/effects/fear-of-extinction',
    )
  })
  it('should route event topics and retain an event default for unknown topics', () => {
    expect(parseEncyclopediaLocation('#/encyclopedia/events')).toEqual({
      section: 'events',
      topic: 'overview',
    })
    expect(parseEncyclopediaLocation('#/encyclopedia/events/outcomes')).toEqual({
      section: 'events',
      topic: 'outcomes',
    })
    expect(parseEncyclopediaLocation('#/encyclopedia/events/missing')).toEqual({
      section: 'events',
      topic: 'overview',
    })
    expect(encyclopediaHref({section: 'events', topic: 'outcomes'})).toBe(
      '#/encyclopedia/events/outcomes',
    )
  })
  it('should default to facilities and reject unrelated routes', () => {
    expect(parseEncyclopediaLocation('#/encyclopedia')).toEqual({
      building: null,
      kind: 'farm',
      planet: null,
      section: 'facilities',
    })
    expect(parseEncyclopediaLocation('')).toBeNull()
    expect(parseEncyclopediaLocation('#/encyclopedia/unknown')).toBeNull()
    expect(parseEncyclopediaLocation('#/other')).toBeNull()
  })
  it('should preserve installed facility identity using the renamed route', () => {
    const link = facilityHref({building: 'home-world:farm:1', kind: 'farm', planet: 'home-world'})
    expect(link).toBe(
      '#/encyclopedia/facilities/farm?planet=home-world&building=home-world%3Afarm%3A1',
    )
    expect(parseEncyclopediaLocation(link)).toEqual({
      building: 'home-world:farm:1',
      kind: 'farm',
      planet: 'home-world',
      section: 'facilities',
    })
    expect(parseEncyclopediaLocation('#/encyclopedia/facilities/missing')?.section).toBe(
      'facilities',
    )
  })
  it('should resolve old facility links into canonical encyclopedia destinations', () => {
    const location = parseEncyclopediaLocation(
      '#/facilities/extractor?planet=home-world&building=water:1',
    )!
    expect(encyclopediaHref(location)).toBe(
      '#/encyclopedia/facilities/farm?planet=home-world&building=water%3A1',
    )
  })
  it('should deep link to a colony topic and default unknown topics to population', () => {
    expect(parseEncyclopediaLocation('#/encyclopedia/colony/energy')).toEqual({
      section: 'colony',
      topic: 'energy',
    })
    expect(encyclopediaHref({section: 'colony', topic: 'energy'})).toBe(
      '#/encyclopedia/colony/energy',
    )
    expect(parseEncyclopediaLocation('#/encyclopedia/colony/missing')).toEqual({
      section: 'colony',
      topic: 'population',
    })
  })
  it('should unify the old water destination with food while keeping production separate', () => {
    expect(parseEncyclopediaLocation('#/encyclopedia/colony/food')).toEqual({
      section: 'colony',
      topic: 'food',
    })
    expect(parseEncyclopediaLocation('#/encyclopedia/colony/water')).toEqual({
      section: 'colony',
      topic: 'food',
    })
    expect(parseEncyclopediaLocation('#/encyclopedia/colony/production')).toEqual({
      section: 'colony',
      topic: 'production',
    })
  })
  it('should rename regeneration to natural production and preserve old links', () => {
    expect(parseEncyclopediaLocation('#/encyclopedia/colony/natural-production')).toEqual({
      section: 'colony',
      topic: 'natural-production',
    })
    expect(parseEncyclopediaLocation('#/encyclopedia/colony/regeneration')).toEqual({
      section: 'colony',
      topic: 'natural-production',
    })
    expect(parseEncyclopediaLocation('#/encyclopedia/colony/recycling')).toEqual({
      section: 'colony',
      topic: 'recycling',
    })
    const previous = parseEncyclopediaLocation('#/encyclopedia/colony/cycles')!
    expect(encyclopediaHref(previous)).toBe('#/encyclopedia/colony/natural-production')
  })
  it('should address exhaustible natural production as a separate entry', () => {
    const location = parseEncyclopediaLocation(
      '#/encyclopedia/colony/exhaustible-natural-production',
    )
    expect(location).toEqual({
      section: 'colony',
      topic: 'exhaustible-natural-production',
    })
    expect(encyclopediaHref(location!)).toBe('#/encyclopedia/colony/exhaustible-natural-production')
  })
})
