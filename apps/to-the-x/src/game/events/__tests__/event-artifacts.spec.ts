import {describe, expect, it} from 'vitest'
import {ARTIFACT_IDS, ownedArtifactsSchema, selectEventArtifacts} from '../event-artifacts'
const context = {
  targets: [
    'physical',
    'people',
    'terrain',
    'subsurface',
    'communication',
    'text',
    'ancient-text',
    'contamination',
    'biosignals',
    'specimen',
    'observations',
    'records',
  ] as const,
}

describe('event artifacts', () => {
  it('should not invent written material or contamination from an old device', () => {
    const owned = ARTIFACT_IDS.map((id) => ({available: true, id}))
    expect(
      selectEventArtifacts({
        owned,
        place: 'mothership',
        targets: ['physical', 'observations'],
        task: 'analysis',
        trigger: 'operation',
      }).map((entry) => entry.id),
    ).toEqual(['ai-support-robot', 'ai-support-system'])
  })
  it('should require a confirmed ancient text target before offering its translator', () => {
    const owned = [{available: true, id: 'ancient-language-translator' as const}]
    expect(
      selectEventArtifacts({
        owned,
        place: 'rocky',
        targets: ['records'],
        task: 'analysis',
        trigger: 'exploration',
      }),
    ).toEqual([])
    expect(
      selectEventArtifacts({
        owned,
        place: 'rocky',
        targets: ['ancient-text'],
        task: 'analysis',
        trigger: 'exploration',
      }).map((entry) => entry.id),
    ).toEqual(['ancient-language-translator'])
  })
  it('should select owned, available artifacts relevant to the triggering activity and task', () => {
    const owned = [
      {available: true, id: 'ai-support-system' as const},
      {available: true, id: 'ai-support-robot' as const},
    ]
    expect(
      selectEventArtifacts({
        ...context,
        owned,
        place: 'rocky',
        task: 'analysis',
        trigger: 'exploration',
      }).map((item) => item.id),
    ).toEqual(['ai-support-robot', 'ai-support-system'])
    expect(
      selectEventArtifacts({
        ...context,
        owned,
        place: 'rocky',
        task: 'transport',
        trigger: 'operation',
      }).map((item) => item.id),
    ).toEqual(['ai-support-robot'])
    expect(
      selectEventArtifacts({
        ...context,
        owned,
        place: 'rocky',
        task: 'negotiation',
        trigger: 'exploration',
      }),
    ).toEqual([])
    expect(
      selectEventArtifacts({
        ...context,
        owned: [{...owned[1], available: false}],
        place: 'rocky',
        task: 'analysis',
        trigger: 'exploration',
      }),
    ).toEqual([])
    expect(
      selectEventArtifacts({
        ...context,
        owned: [],
        place: 'rocky',
        task: 'analysis',
        trigger: 'exploration',
      }),
    ).toEqual([])
  })
  it('should exclude unsupported tools from gas giants without removing ownership', () => {
    const owned = ARTIFACT_IDS.map((id) => ({available: true, id}))
    const selected = selectEventArtifacts({
      ...context,
      owned,
      place: 'gas-giant',
      task: 'analysis',
      trigger: 'exploration',
    })
    const ids = selected.map((artifact) => artifact.id)
    expect(ids).not.toContain('strata-scanner')
    expect(ids).not.toContain('scout-drone')
    expect(ids).not.toContain('ai-support-robot')
    expect(ids).toContain('ai-support-system')
    expect(ids).toContain('environment-isolation')
    expect(owned).toHaveLength(10)
    expect(
      selectEventArtifacts({
        ...context,
        owned,
        place: 'gas-giant',
        task: 'analysis',
        trigger: 'operation',
      }),
    ).toEqual([])
  })
  it.each(['rocky', 'icy', 'asteroids'] as const)(
    'should permit strata scanning on %s',
    (place) => {
      const owned = [{available: true, id: 'strata-scanner' as const}]
      expect(
        selectEventArtifacts({...context, owned, place, task: 'analysis', trigger: 'exploration'}),
      ).toHaveLength(1)
    },
  )
  it.each(['orbit', 'mothership'] as const)(
    'should not turn %s into a subsurface location',
    (place) => {
      const owned = [{available: true, id: 'strata-scanner' as const}]
      expect(
        selectEventArtifacts({...context, owned, place, task: 'analysis', trigger: 'exploration'}),
      ).toEqual([])
    },
  )
  it('should keep terrain reconnaissance on solid locations rather than planetary orbit', () => {
    const input = {
      owned: [{available: true, id: 'scout-drone' as const}],
      targets: ['terrain'] as const,
      task: 'transport' as const,
      trigger: 'exploration' as const,
    }
    expect(selectEventArtifacts({...input, place: 'orbit'})).toEqual([])
    expect(selectEventArtifacts({...input, place: 'rocky'}).map((artifact) => artifact.id)).toEqual(
      ['scout-drone'],
    )
  })
  it('should reject unknown or duplicate ownership entries and expose only registered capabilities', () => {
    expect(ownedArtifactsSchema.safeParse([{available: true, id: 'unknown'}]).success).toBe(false)
    const owned = [{available: true, id: 'ai-support-robot' as const}]
    expect(ownedArtifactsSchema.safeParse([...owned, ...owned]).success).toBe(false)
    expect(ownedArtifactsSchema.safeParse([{...owned[0], effects: ['승리 확정']}]).success).toBe(
      false,
    )
    expect(
      selectEventArtifacts({
        ...context,
        owned,
        place: 'rocky',
        task: 'rescue',
        trigger: 'exploration',
      })[0],
    ).toMatchObject({
      effects: [
        '탐사 현장의 물리 작업을 보조함.',
        '주변 변화와 위험 징후를 살피고 탐사 중 상황 판단을 보조함.',
      ],
      name: 'AI 보조 로봇',
    })
  })
  it('should provide separate exploration and facility functions for the same owned artifact', () => {
    const owned = [{available: true, id: 'specimen-sealer' as const}]
    expect(
      selectEventArtifacts({
        ...context,
        owned,
        place: 'rocky',
        task: 'analysis',
        trigger: 'exploration',
      })[0].effects,
    ).toEqual(['탐사에서 채집한 표본을 밀봉해 오염과 유출을 줄이고 운반을 보조함.'])
    expect(
      selectEventArtifacts({
        ...context,
        owned,
        place: 'rocky',
        task: 'analysis',
        trigger: 'operation',
      })[0].effects,
    ).toEqual(['시설에서 취급하는 표본을 밀봉·보관하고 교차 오염 방지를 보조함.'])
  })
  it('should restrict facility devices and distinguish current and ancient translation', () => {
    const owned = [
      {available: true, id: 'scout-drone' as const},
      {available: true, id: 'strata-scanner' as const},
      {available: true, id: 'language-translator' as const},
      {available: true, id: 'ancient-language-translator' as const},
    ]
    expect(
      selectEventArtifacts({
        ...context,
        owned,
        place: 'rocky',
        task: 'analysis',
        trigger: 'operation',
      }).map((entry) => entry.id),
    ).toEqual(['language-translator', 'ancient-language-translator'])
    expect(
      selectEventArtifacts({
        ...context,
        owned,
        place: 'rocky',
        task: 'negotiation',
        trigger: 'exploration',
      }).map((entry) => entry.id),
    ).toEqual(['language-translator'])
  })
})
