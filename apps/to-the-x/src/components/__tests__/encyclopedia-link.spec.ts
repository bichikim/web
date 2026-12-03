/** @vitest-environment jsdom */
import {describe, expect, it} from 'vitest'
import {resolveEncyclopediaLink} from '../encyclopedia-link'

describe('resolveEncyclopediaLink', () => {
  it('should resolve moved status documents and older links into the separate tab', () => {
    expect(
      resolveEncyclopediaLink({source: 'colony/population.md', url: '../effects/overview.md'}),
    ).toBe('#/encyclopedia/effects/overview')
    expect(resolveEncyclopediaLink({source: 'colony/population.md', url: 'buffs-debuffs.md'})).toBe(
      '#/encyclopedia/effects/overview',
    )
    expect(
      resolveEncyclopediaLink({source: 'effects/overview.md', url: '../colony/population.md'}),
    ).toBe('#/encyclopedia/colony/population')
    expect(
      resolveEncyclopediaLink({source: 'colony/population.md', url: '../effects/missing.md'}),
    ).toBeNull()
  })
  it('should link to individual effects and back to their definition', () => {
    expect(
      resolveEncyclopediaLink({
        source: 'colony/population.md',
        url: '../effects/fear-of-extinction.md',
      }),
    ).toBe('#/encyclopedia/effects/fear-of-extinction')
    expect(
      resolveEncyclopediaLink({source: 'effects/fear-of-extinction.md', url: 'overview.md'}),
    ).toBe('#/encyclopedia/effects/overview')
  })
  it('should link event rules to each other and existing concepts without inventing unknown pages', () => {
    expect(resolveEncyclopediaLink({source: 'events/composition.md', url: 'outcomes.md'})).toBe(
      '#/encyclopedia/events/outcomes',
    )
    expect(
      resolveEncyclopediaLink({source: 'events/tasks.md', url: '../colony/production.md'}),
    ).toBe('#/encyclopedia/colony/production')
    expect(
      resolveEncyclopediaLink({source: 'colony/journey.md', url: '../events/overview.md'}),
    ).toBe('#/encyclopedia/events/overview')
    expect(resolveEncyclopediaLink({source: 'events/overview.md', url: 'missing.md'})).toBeNull()
  })
  it('should resolve relative Markdown links using the document location', () => {
    expect(
      resolveEncyclopediaLink({source: 'colony/natural-production.md', url: 'resources.md'}),
    ).toBe('#/encyclopedia/colony/resources')
    expect(
      resolveEncyclopediaLink({
        source: 'colony/exhaustible-natural-production.md',
        url: 'natural-production.md',
      }),
    ).toBe('#/encyclopedia/colony/natural-production')
    expect(resolveEncyclopediaLink({source: 'colony/food.md', url: '../facilities/farm.md'})).toBe(
      '#/encyclopedia/facilities/farm',
    )
    expect(
      resolveEncyclopediaLink({source: 'colony/food.md', url: '#/encyclopedia/colony/water'}),
    ).toBe('#/encyclopedia/colony/food')
  })
  it('should retain web and mail links while rejecting unknown entries and unsupported protocols', () => {
    expect(
      resolveEncyclopediaLink({source: 'colony/food.md', url: 'https://example.com/guide'}),
    ).toBe('https://example.com/guide')
    expect(
      resolveEncyclopediaLink({source: 'colony/food.md', url: 'mailto:hello@example.com'}),
    ).toBe('mailto:hello@example.com')
    for (const url of [
      'missing.md',
      '../../missing.md',
      // oxlint-disable-next-line no-script-url -- Verifies that executable destinations are rejected.
      'javascript:alert(1)',
      'data:text/html,test',
      'http://[',
    ]) {
      expect(resolveEncyclopediaLink({source: 'colony/food.md', url})).toBeNull()
    }
  })
})
