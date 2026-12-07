import {describe, expect, it} from 'vitest'
import {composeEvent} from '../compose'
import {randomDraft} from '../random-draft'
import {eventChoices} from '../event-choices'
import {DEFAULT_PLAYER} from '../../../game/events/player-context'

describe('composeEvent', () => {
  it.each(['rocky', 'orbit'] as const)(
    'should give limited rescue an extraction destination and all-request goal on %s',
    (place) => {
      const result = composeEvent({
        ...randomDraft(731),
        deadline: null,
        place,
        preset: 'rescue',
        seed: 2026111143,
        task: 'rescue',
        trigger: 'exploration',
      })
      expect(result.ok).toBe(true)
      if (result.ok) {
        expect(result.narration.facts).toEqual(
          expect.arrayContaining([
            expect.stringContaining('임시 보호 공간'),
            expect.stringContaining('모든 구조 요청 대상'),
          ]),
        )
        const priorities = result.narration.choiceRules.frames.map((frame) => frame.priority)
        expect(priorities).not.toEqual(result.event.preset.priorities)
        expect(priorities).toEqual([
          expect.stringContaining('요청 순서'),
          expect.stringContaining('생존 조건'),
        ])
        expect(priorities.every((priority) => priority.includes('옮'))).toBe(true)
        expect(JSON.stringify(result.narration)).not.toContain(result.event.hiddenFact)
      }
    },
  )
  it('should keep limited-rescue transport on its existing priorities without rescue-only facilities', () => {
    const result = composeEvent({
      ...randomDraft(731),
      deadline: null,
      place: 'rocky',
      preset: 'rescue',
      task: 'transport',
      trigger: 'exploration',
    })
    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.narration.choiceRules.frames.map((frame) => frame.priority)).toEqual(
        result.event.preset.priorities,
      )
      expect(result.narration.facts).not.toEqual(
        expect.arrayContaining([expect.stringContaining('임시 보호 공간')]),
      )
      expect(result.event.task.id).toBe('transport')
    }
  })
  it('should connect biosignature rescue to a protection target and actions without revealing its nature', () => {
    const result = composeEvent({
      ...randomDraft(731),
      place: 'icy',
      preset: 'biosignature',
      seed: 2026111102,
      task: 'rescue',
      trigger: 'exploration',
    })
    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.narration.facts).toEqual(
        expect.arrayContaining([expect.stringContaining('보호 대상')]),
      )
      expect(result.narration.choiceRules.frames.map((frame) => frame.priority)).toEqual([
        expect.stringContaining('분리'),
        expect.stringContaining('경계'),
      ])
      expect(result.narration.completion).toMatchObject({kind: 'execution'})
      expect(JSON.stringify(result.narration)).not.toContain(result.event.hiddenFact)
    }
  })
  it.each(['research', 'analysis'] as const)(
    'should keep biosignature %s focused on observation without adding a rescue target',
    (task) => {
      const result = composeEvent({
        ...randomDraft(731),
        place: 'icy',
        preset: 'biosignature',
        seed: 2026111102,
        task,
        trigger: 'exploration',
      })
      expect(result.ok).toBe(true)
      if (result.ok) {
        expect(result.narration.completion).toEqual({kind: 'knowledge'})
        expect(result.narration.choiceRules.frames.map((frame) => frame.priority)).toEqual(
          result.event.preset.priorities,
        )
        expect(result.narration.facts).not.toEqual(
          expect.arrayContaining([expect.stringContaining('보호 대상')]),
        )
      }
    },
  )
  it.each(['research', 'negotiation', 'transport'] as const)(
    'should supply the promise materials independently of sampled clues for %s',
    (task) => {
      const result = composeEvent({
        ...randomDraft(731),
        deadline: null,
        place: 'icy',
        preset: 'promise',
        seed: 2026111043,
        task,
        trigger: 'exploration',
      })
      expect(result.ok).toBe(true)
      if (result.ok) {
        expect(result.narration.facts.join(' ')).toContain(
          '요청에는 약속의 원문과 함께 보관된 생활 기록이 첨부돼 있다.',
        )
      }
    },
  )

  it.each([1, 731])(
    'should disclose record exposure once regardless of sampled clues: %s',
    (seed) => {
      const result = composeEvent({
        ...randomDraft(731),
        place: 'rocky',
        preset: 'inheritance',
        seed,
        task: 'analysis',
        trigger: 'exploration',
      })
      if (!result.ok) {
        throw new Error('Invalid fixture')
      }
      expect(
        result.narration.facts.filter(
          (fact) => fact === '검증에 필요한 조작이 원본 기록을 훼손할 수 있다.',
        ),
      ).toHaveLength(1)
    },
  )

  it('should select transport priorities without changing the analysis priorities', () => {
    const result = composeEvent({
      ...randomDraft(731),
      deadline: null,
      place: 'mothership',
      preset: 'debt',
      task: 'transport',
      trigger: 'operation',
    })
    expect(result.ok).toBe(true)
    const analysis = composeEvent({
      ...randomDraft(731),
      deadline: null,
      place: 'mothership',
      preset: 'debt',
      task: 'analysis',
      trigger: 'operation',
    })
    expect(analysis.ok).toBe(true)
    if (result.ok && analysis.ok) {
      expect(result.narration.choiceRules.frames).not.toEqual(analysis.narration.choiceRules.frames)
      expect(analysis.narration.choiceRules.frames.map((frame) => frame.priority)).toEqual(
        analysis.event.preset.priorities,
      )
    }
  })
  it('should distinguish restoring a controller function from starting it in a stable habitat', () => {
    const result = composeEvent({
      ...randomDraft(731),
      deadline: null,
      place: 'rocky',
      preset: 'stewardship',
      task: 'repair',
      trigger: 'operation',
    })
    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.narration.completion).toMatchObject({kind: 'execution'})
      expect(result.narration.facts).toContain(
        '관리 장치는 고장으로 재가동할 수 없다. 작동 기능을 복구해도 자동으로 재가동되지는 않는다.',
      )
      expect(result.narration.choiceRules.frames[0].priority).toContain('정지 상태')
      expect(result.narration.choiceRules.frames[1].priority).toContain('재가동')
      expect(result.narration.choiceRules.frames.map((frame) => frame.commitment)).toEqual(
        result.event.preset.taskCommitments?.repair,
      )
    }
  })
  it('should preserve registered decision wording for knowledge tasks without applying repair wording', () => {
    const result = composeEvent({
      ...randomDraft(731),
      deadline: null,
      place: 'rocky',
      preset: 'stewardship',
      task: 'research',
      trigger: 'operation',
    })
    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.narration.choiceRules.frames.map((frame) => frame.commitment)).toEqual(
        result.event.preset.commitments,
      )
      expect(result.narration.choiceRules.frames.map((frame) => frame.commitment)).not.toEqual(
        result.event.preset.taskCommitments?.repair,
      )
    }
  })
  it('should reject memory restoration as repair when the preservation choice excludes it', () => {
    expect(
      composeEvent({
        ...randomDraft(731),
        deadline: null,
        place: 'mothership',
        preset: 'memory',
        task: 'repair',
        trigger: 'operation',
      }),
    ).toMatchObject({issues: ['compatibility'], ok: false})
  })
  it('should provide a concrete repair target without exposing the missing design conditions', () => {
    const draft = {
      ...randomDraft(731),
      deadline: null,
      place: 'rocky',
      preset: 'inheritance',
      task: 'repair',
      trigger: 'exploration',
    }
    const result = composeEvent(draft)
    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.narration.place).toBe('rocky')
      expect(result.narration.facts).toContain(
        '현장에는 기록과 같은 구조의 작동을 멈춘 장치가 있다. 수리 대상은 이 장치다.',
      )
      expect(JSON.stringify(result.narration)).not.toContain(result.event.hiddenFact)
      expect(composeEvent({...draft, task: 'analysis'})).toMatchObject({
        narration: {
          facts: expect.not.arrayContaining([
            '현장에는 기록과 같은 구조의 작동을 멈춘 장치가 있다. 수리 대상은 이 장치다.',
          ]),
        },
      })
    }
  })
  it('should pass relevant usable artifacts and current research without traits or raw decision history', () => {
    const player = {
      ...DEFAULT_PLAYER,
      artifacts: [{available: true, id: 'ai-support-robot' as const}],
      decisions: [
        {
          choice: 'resolve' as const,
          id: 'old',
          importance: 9,
          place: '이전 장소',
          summary: '오래된 결정 원문',
          task: 'analysis' as const,
        },
      ],
    }
    const result = composeEvent(
      {...randomDraft(731), preset: 'machine', trigger: 'operation'},
      player,
    )
    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.narration.artifacts).toEqual([
        expect.objectContaining({id: 'ai-support-robot'}),
      ])
      expect(result.narration.player).toEqual({current: player.current, scale: player.scale})
      expect(result.narration.narrativeContext).not.toHaveProperty('tendencies')
      expect(JSON.stringify(result.narration)).not.toContain('오래된 결정 원문')
      expect(result.narration.choiceRules).not.toHaveProperty('maximumTraits')
    }
  })
  it('should give environmental events specific public clues without adding an encounter actor', () => {
    const draft = {
      ...randomDraft(731),
      deadline: null,
      place: 'gas-giant' as const,
      preset: 'quiet' as const,
      task: 'analysis' as const,
      trigger: 'exploration' as const,
    }
    const result = composeEvent(draft)
    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.narration.actor).toBeNull()
      expect(result.narration.facts).toHaveLength(3)
      expect(result.narration.question.length).toBeGreaterThan(0)
      expect(JSON.stringify(result.narration)).not.toContain(result.event.hiddenFact)
      expect(composeEvent({...draft, workload: draft.workload + 1})).toMatchObject({
        narration: {facts: result.narration.facts},
      })
    }
  })
  it('should assign probabilities to completed outcomes and reserve mixed effects for validated plans', () => {
    const result = composeEvent({
      ...randomDraft(731),
      failure: true,
      failureChance: 30,
      partial: true,
      partialChance: 20,
    })
    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(
        result.event.outcomes
          .filter((outcome) => outcome.kind !== 'closed')
          .map((outcome) => outcome.chance),
      ).toEqual([50, 20, 30])
      const mixed = result.event.outcomes.find((outcome) => outcome.kind === 'partial')
      expect(mixed?.condition).toMatchObject({fraction: 1, kind: 'completion'})
      expect(mixed).not.toHaveProperty('effects')
    }
    expect(
      composeEvent({
        ...randomDraft(731),
        failure: true,
        failureChance: 60,
        partial: true,
        partialChance: 40,
      }),
    ).toMatchObject({fields: ['failureChance', 'partialChance'], ok: false})
  })
  it('should accept one custom location name and omit a separate site and withdrawal action', () => {
    const result = composeEvent({
      ...randomDraft(731),
      locationName: '푸른 고리',
      place: 'rocky',
      preset: 'machine',
      task: 'containment',
      trigger: 'exploration',
    })
    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.event.task.name).toBe('봉쇄')
      expect(result.narration.location).toContain('푸른 고리')
      expect(result.narration).not.toHaveProperty('site')
      expect(result.narration.actions.map((action) => action.id)).toEqual(['resolve', 'ignore'])
      expect(result.event.planet?.name).toBe('푸른 고리')
    }
  })
  it('should use completion probabilities even without a deadline', () => {
    const result = composeEvent({...randomDraft(731), deadline: null, failure: true, partial: true})
    expect(result.ok && result.event.outcomes.map((outcome) => outcome.kind)).toEqual([
      'success',
      'partial',
      'failure',
    ])
  })
  it.each(['rocky', 'icy', 'gas-giant', 'orbit', 'asteroids', 'mothership'] as const)(
    'should provide stable location and site names for %s without changing work rules',
    (place) => {
      const draft = {
        ...randomDraft(731),
        ...eventChoices({place, task: 'analysis'}).selection,
        deadline: null,
      }
      const result = composeEvent(draft)
      expect(result.ok).toBe(true)
      if (result.ok) {
        expect(result.event.locationName).toEqual(expect.any(String))
        expect(result.narration.location).toContain(result.event.locationName)
        expect(result.narration).not.toHaveProperty('site')
        expect(composeEvent({...draft, workload: draft.workload + 1})).toMatchObject({
          event: {locationName: result.event.locationName},
        })
        if (result.event.planet !== null) {
          expect(result.event.locationName).toBe(result.event.planet.name)
        }
      }
    },
  )
  it('should reproduce a valid event and its public narrative input from the same seed', () => {
    const draft = randomDraft(731)
    const before = structuredClone(draft)
    const first = composeEvent(draft)
    expect(first.ok).toBe(true)
    expect(composeEvent(randomDraft(731))).toEqual(first)
    expect(draft).toEqual(before)
    if (first.ok) {
      expect(first.event.estimatedTurns).toBeGreaterThanOrEqual(draft.minimumTurns)
      expect(JSON.stringify(first.narration)).not.toContain(first.event.hiddenFact)
      expect(first.narration).not.toHaveProperty('outcomes')
      expect(first.narration.actions[0]).toMatchObject({id: 'resolve', workload: draft.workload})
      expect(first.event.outcomes.filter((outcome) => outcome.kind === 'success')).toHaveLength(1)
    }
  })
  it('should identify the planet whose orbit contains an event and expose it consistently', () => {
    const draft = {
      ...randomDraft(731),
      deadline: null,
      place: 'orbit' as const,
      task: 'research' as const,
    }
    const result = composeEvent(draft)
    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.event.planet).toMatchObject({
        id: expect.any(String),
        kind: expect.any(String),
        kindName: expect.any(String),
        name: expect.any(String),
      })
      expect(result.narration.planet).toEqual(result.event.planet)
      expect(result.narration.location).toContain(result.event.planet!.name)
      expect(composeEvent({...draft, rate: draft.rate + 1})).toMatchObject({
        event: {planet: result.event.planet},
      })
    }
  })
  it('should not invent a parent planet for an asteroid belt or mothership interior', () => {
    for (const place of ['asteroids', 'mothership'] as const) {
      const result = composeEvent({
        ...randomDraft(731),
        ...eventChoices({place, task: 'analysis'}).selection,
      })
      expect(result.ok).toBe(true)
      if (result.ok) {
        expect(result.event.planet).toBeNull()
        expect(result.narration.planet).toBeNull()
        expect(result.narration.location).toBe(
          `${result.event.locationName} ${result.event.place.name}`,
        )
      }
    }
  })
  it('should distinguish throughput, minimum time and inclusive deadline', () => {
    const draft = {...randomDraft(731), deadline: 3, minimumTurns: 3, rate: 20, workload: 40}
    const composed = composeEvent(draft)
    expect(composed.ok && composed.event.estimatedTurns).toBe(3)
    expect(composeEvent({...draft, deadline: 2})).toMatchObject({issues: ['deadline'], ok: false})
  })
  it('should reject non-finite, negative and incomplete numeric inputs without producing a payload', () => {
    for (const values of [
      {rate: 0},
      {workload: NaN},
      {seed: -1},
      {minimumTurns: 1.5},
      {deadline: Infinity},
    ]) {
      expect(composeEvent({...randomDraft(731), ...values})).toMatchObject({
        issues: ['input'],
        ok: false,
      })
    }
  })
  it('should reject incompatible site tasks before constructing a narrative', () => {
    expect(composeEvent({...randomDraft(731), place: 'gas-giant', task: 'rescue'})).toMatchObject({
      issues: ['compatibility'],
      ok: false,
    })
  })
  it('should define expiry even when failure and partial outcomes are omitted', () => {
    const result = composeEvent({...randomDraft(731), deadline: 10, failure: false, partial: false})
    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.event.outcomes.map((outcome) => outcome.kind)).toEqual(['success', 'closed'])
      expect(result.event.outcomes[1].condition).toMatchObject({deadline: 10, kind: 'expiry'})
    }
    const endless = composeEvent({
      ...randomDraft(731),
      deadline: null,
      failure: false,
      partial: false,
    })
    expect(endless.ok && endless.event.outcomes.map((outcome) => outcome.kind)).toEqual(['success'])
  })
  it('should retain optional outcomes and keep deadline handling subordinate to success', () => {
    const result = composeEvent({...randomDraft(731), deadline: 10, failure: true, partial: true})
    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.event.outcomes.map((outcome) => outcome.kind)).toEqual([
        'success',
        'partial',
        'failure',
        'closed',
      ])
      expect(result.event.outcomes[1].condition).toMatchObject({fraction: 1, kind: 'completion'})
    }
  })
})
