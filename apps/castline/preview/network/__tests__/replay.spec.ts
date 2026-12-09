import {describe, expect, it} from 'vitest'
import {createDuel} from '../../duel/resolve-phase'
import {type RecordedPhase, ReplayArchive} from '../replay'

function recordedDuel(): RecordedPhase[] {
  const opening = createDuel()
  const halfway = createDuel()
  halfway.phase = 'followUp'
  halfway.fighters.opponent.traps.push({from: 2, id: '666', through: 4})
  const final = structuredClone(halfway)
  final.phase = 'ended'
  final.winner = 'wizard'
  final.fighters.opponent.hp = 0
  return [
    {
      packet: {
        after: halfway,
        before: opening,
        events: [
          {kind: 'trap', privateTo: 'opponent', text: 'private trap event'},
          {kind: 'phase', text: 'public spell event'},
        ],
      },
      scripts: {
        opponent: {source: 'private opponent source'},
        wizard: {source: 'own wizard source'},
      },
    },
    {packet: {after: final, before: halfway, events: []}, scripts: {}},
  ]
}

describe('ReplayArchive', () => {
  it('should paginate phase snapshots in order without exposing either opponent’s private information', () => {
    const archive = new ReplayArchive()
    archive.save(1, recordedDuel())
    const page = archive.read('wizard', {limit: 1})
    expect(page).toMatchObject({
      match: {id: 1, phaseCount: 2, winner: 'wizard'},
      nextOffset: 1,
    })
    expect(page?.frames[0]).toMatchObject({
      after: {fighters: {opponent: {traps: [{element: 'dark', id: ''}]}}, phase: 'followUp'},
      before: {phase: 'main'},
      events: [{text: 'public spell event'}],
      source: 'own wizard source',
    })
    const last = archive.read('wizard', {id: 1, offset: 1})
    expect(last?.nextOffset).toBeNull()
    expect(last?.frames[0]?.after.fighters.opponent.hp).toBe(0)
    expect(last?.frames[0]?.before).toEqual(page?.frames[0]?.after)

    const opposite = archive.read('opponent', {})?.frames[0]
    expect(opposite?.events.map(({text}) => text)).toEqual([
      'private trap event',
      'public spell event',
    ])
    expect(opposite?.source).toBe('private opponent source')
  })

  it('should keep prior replays available when a rematch finishes', () => {
    const archive = new ReplayArchive()
    archive.save(1, recordedDuel())
    archive.save(2, recordedDuel())
    expect(archive.list().map(({id}) => id)).toEqual([2, 1])
    expect(archive.read('wizard', {id: 1})?.match.id).toBe(1)
    expect(archive.read('wizard', {id: 3})).toBeNull()
  })

  it('should scope an analysis token to one replay and seat and expire it', () => {
    const archive = new ReplayArchive()
    archive.save(1, recordedDuel())
    archive.save(2, recordedDuel())
    const grant = archive.issueAnalysis(1, 'opponent', 0)
    if (!grant) {
      throw new Error('Expected an analysis grant for the completed replay')
    }
    expect(archive.authorizeAnalysis(grant, 100)).toEqual({id: 1, side: 'opponent'})
    expect(archive.authorizeAnalysis(grant, 3_600_000)).toBeNull()
    expect(archive.issueAnalysis(3, 'wizard', 0)).toBeNull()
  })
})
