import {describe, expect, it} from 'vitest'
import {createDuel} from '../../duel/resolve-phase'
import {publicPacket} from '../visibility'

describe('publicPacket', () => {
  it('should hide both sides’ untriggered trap IDs and private events from a spectator', () => {
    const duel = createDuel()
    duel.fighters.wizard.traps.push({from: 2, id: '666', through: 4})
    duel.fighters.opponent.traps.push({from: 2, id: 'bolt-split', through: 4})
    const packet = publicPacket({
      after: duel,
      before: duel,
      events: [
        {kind: 'trap', privateTo: 'wizard', text: 'wizard private event'},
        {kind: 'trap', privateTo: 'opponent', text: 'opponent private event'},
        {kind: 'phase', text: 'public event'},
      ],
    })
    expect(packet.after.fighters.wizard.traps).toEqual([
      {element: 'dark', from: 2, id: '', through: 4},
    ])
    expect(packet.before.fighters.opponent.traps).toEqual([
      {element: 'wind', from: 2, id: '', through: 4},
    ])
    expect(packet.events).toEqual([{kind: 'phase', text: 'public event'}])
  })
})
