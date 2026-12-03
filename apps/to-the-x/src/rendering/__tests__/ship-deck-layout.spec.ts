import {expect, it} from 'vitest'
import {SETTINGS} from '../../game/settings/current'
import {shipDeckLayout} from '../ship-deck-layout'

it('should draw one continuous three-slot warp installation and keep empty sections', () => {
  const deck = shipDeckLayout({modules: SETTINGS.initial.mothership.modules, sections: 2})
  expect(deck.sections[0].modules.filter(({id}) => id === 'warp')).toEqual([
    {id: 'warp', start: 0, width: 3},
  ])
  expect(deck.sections[1]).toEqual({index: 1, modules: [], used: 0})
})

it('should keep a module together when a later ring can fit it', () => {
  const modules = {...SETTINGS.initial.mothership.modules, cloning: 1, storage: 10}
  const expanded = shipDeckLayout({modules, sections: 2})
  expect(expanded.sections[0].modules.some(({id}) => id === 'cloning')).toBe(false)
  expect(expanded.sections[1].modules).toEqual([{id: 'cloning', start: 0, width: 8}])
})

it('should keep an installation accessible when an older save exceeds its slot capacity', () => {
  const modules = {...SETTINGS.initial.mothership.modules, cloning: 2, fertility: 1, storage: 10}
  const overfull = shipDeckLayout({modules, sections: 2})
  expect(overfull.sections.map((ring) => ring.modules.at(-1))).toEqual([
    {id: 'fertility', start: 15, width: 3},
    {id: 'fertility', start: 16, width: 2},
  ])
  expect(overfull.unplaced).toEqual(['fertility'])
})
