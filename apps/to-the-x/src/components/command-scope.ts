import type {Order} from '../game/types'
export const planetCommand = (action: Order['type']) =>
  [
    'move',
    'send',
    'settle',
    'facility',
    'station',
    'manage-facility',
    'transfer',
    'reclaim',
    'restore',
  ].includes(action)
export const systemCommand = (action: Order['type']) =>
  ['route', 'warp', 'analyze'].includes(action)
export const yardCommand = (action: Order['type']) => action === 'mothership' || action === 'craft'
