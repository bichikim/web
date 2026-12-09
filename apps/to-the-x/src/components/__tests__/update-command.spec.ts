import {expect, it} from 'vitest'
import {createReadyGame} from '../../game/__tests__/fixtures/departure'
import {INITIAL_COMMAND} from '../command'
import {updateCommand} from '../update-command'

const ready = createReadyGame({cause: 'flare', seed: 731})
const miner = ready.crafts.find((craft) => craft.role === 'miner')!
const state = {...ready, crafts: [...ready.crafts, {...miner, id: 'miner-2'}]}

it('should preserve the selected compatible craft and fleet when choosing a mission', () => {
  expect(updateCommand({...INITIAL_COMMAND, craft: 'miner-2'}, 'job', 'food', state).craft).toBe(
    'miner-2',
  )
  expect(updateCommand({...INITIAL_COMMAND, craft: 'all'}, 'job', 'food', state).craft).toBe('all')
})

it('should select a docked compatible craft when the selected role cannot perform the mission', () => {
  expect(updateCommand(INITIAL_COMMAND, 'job', 'food', state).craft).toBe(miner.id)
})
