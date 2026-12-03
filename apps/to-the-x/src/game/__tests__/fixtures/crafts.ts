import {createGame} from '../../create'
import {createCraft} from '../../crafts'
import type {GameState} from '../../types'
const initial = createGame({cause: 'flare', seed: 731})
export const deployedGame = (): GameState => ({
  ...initial,
  armor: 100,
  crafts: [
    {
      ...createCraft('scout-1', '탐사선 01', 'scout'),
      job: 'survey',
      planet: initial.origin.planet,
      status: 'working',
    },
    createCraft('miner-1', '채집선 01', 'miner'),
  ],
  disabled: [],
  energy: 100,
  hull: 100,
  mothership: {kind: 'ready'},
})
