import {describe, expect, it} from 'vitest'
import {DEFAULT_PLAYER} from '../../../../game/events/player-context'
import {applyOutcomeEffects} from '../../../../game/events/apply-outcome-effects'
import {composeBrief} from '../compose-brief'
import {randomSetup} from '../random-setup'

describe('composeBrief', () => {
  it('should provide context, exact choice count and fixed effects without any story template', () => {
    const setup = {...randomSetup(731), choiceCount: 3, locationName: '아르카'}
    const result = composeBrief(setup, DEFAULT_PLAYER)
    if (!result.ok) {
      throw new Error('Expected a valid brief')
    }
    expect(result.draft).not.toHaveProperty('preset')
    expect(result.narration.choiceRules).toEqual({
      actionIds: ['resolve-1', 'resolve-2'],
      ignoreId: 'ignore',
      total: 3,
    })
    expect(result.narration.context.locationName).toBe('아르카')
    expect(result.narration.context.player.scale).toEqual({maximum: 10, minimum: 0})
    for (const key of ['preset', 'frames', 'facts', 'hiddenFact', 'question']) {
      expect(result.narration).not.toHaveProperty(key)
      expect(result.event).not.toHaveProperty(key)
    }
    expect(composeBrief(setup, DEFAULT_PLAYER)).toEqual(result)
  })

  it('should keep actual effects within available quantities and the supplied maximum change', () => {
    const result = composeBrief({
      ...randomSetup(2),
      failure: true,
      maximumGain: 10,
      maximumLoss: 10,
      partial: true,
    })
    if (!result.ok) {
      throw new Error('Expected a valid brief')
    }
    for (const outcome of result.narration.outcomes) {
      expect(
        applyOutcomeEffects({
          context: result.context,
          effects: outcome.effects,
          kind: outcome.kind,
          resolution: 'test',
        }).ok,
      ).toBe(true)
      for (const amount of outcome.amounts) {
        expect(Math.abs(amount.delta)).toBeLessThanOrEqual(amount.maximumChange)
        expect(amount.maximumChange).toBeLessThanOrEqual(10)
      }
    }
    expect(result.narration.outcomes.some((outcome) => outcome.kind === 'partial')).toBe(true)
  })

  it('should reject preset input, invalid choice counts and impossible deadlines before generation', () => {
    const setup = randomSetup(731)
    for (const invalid of [
      {...setup, preset: 'rescue'},
      {...setup, choiceCount: 1},
      {...setup, choiceCount: 6},
      {...setup, deadline: 1, minimumTurns: 5},
      {...setup, maximumLoss: 0, partial: true},
    ]) {
      expect(composeBrief(invalid).ok).toBe(false)
    }
  })
})

describe('edited outcome effects', () => {
  const setup = {...randomSetup(731), choiceCount: 3, partial: true}
  it('should preserve edited success, partial and failure amounts in the LLM input and applied state', () => {
    const edits = [
      {
        choiceId: 'resolve-1',
        gain: {amount: 1, target: 'stock:energy'},
        kind: 'success',
        loss: null,
      },
      {
        choiceId: 'resolve-1',
        gain: null,
        kind: 'failure',
        loss: {amount: 3, target: 'stock:metal'},
      },
      {
        choiceId: 'resolve-2',
        gain: {amount: 2, target: 'stock:food'},
        kind: 'partial',
        loss: {amount: 4, target: 'stock:alloy'},
      },
    ]
    const result = composeBrief({...setup, outcomeEdits: edits})
    const baseline = composeBrief(setup)
    if (!result.ok || !baseline.ok) {
      throw new Error('Expected valid edited brief')
    }
    expect(result.narration.outcomes[0].amounts).toEqual([
      {delta: 1, maximumChange: 10, name: '에너지', target: 'stock:energy'},
    ])
    for (const edit of edits) {
      const outcome = result.narration.outcomes.find(
        (entry) => entry.choiceId === edit.choiceId && entry.kind === edit.kind,
      )!
      const applied = applyOutcomeEffects({
        context: result.context,
        effects: outcome.effects,
        kind: outcome.kind,
        resolution: 'event',
      })
      expect(applied.ok).toBe(true)
      if (!applied.ok) {
        throw new Error('Expected applied changes')
      }
      for (const selection of [edit.gain, edit.loss]) {
        if (selection !== null) {
          expect(
            applied.changes.find((change) => change.target === selection.target),
          ).toMatchObject({
            after:
              result.context.world.quantities.find((entry) => entry.id === selection.target)!
                .value + (selection === edit.gain ? selection.amount : -selection.amount),
          })
        }
      }
    }
    expect(
      result.narration.outcomes.find(
        (entry) => entry.choiceId === 'resolve-2' && entry.kind === 'success',
      ),
    ).toEqual(
      baseline.narration.outcomes.find(
        (entry) => entry.choiceId === 'resolve-2' && entry.kind === 'success',
      ),
    )
  })
  it('should remove zero amounts without adding a resource reward or loss', () => {
    const result = composeBrief({
      ...setup,
      outcomeEdits: [
        {
          choiceId: 'resolve-1',
          gain: {amount: 0, target: 'stock:metal'},
          kind: 'success',
          loss: null,
        },
        {
          choiceId: 'resolve-1',
          gain: null,
          kind: 'failure',
          loss: {amount: 0, target: 'stock:metal'},
        },
      ],
    })
    if (!result.ok) {
      throw new Error('Expected zero effects')
    }
    expect(result.narration.outcomes[0].effects).toEqual([
      {delta: 1, kind: 'quantity', target: `resolution:${setup.task}`},
    ])
    expect(
      result.narration.outcomes.find(
        (entry) => entry.choiceId === 'resolve-1' && entry.kind === 'failure',
      )?.effects,
    ).toEqual([])
  })
  it.each([
    {choiceId: 'resolve-1', gain: {amount: 11, target: 'stock:metal'}, kind: 'success', loss: null},
    {choiceId: 'resolve-1', gain: {amount: 1, target: 'missing'}, kind: 'success', loss: null},
    {choiceId: 'resolve-1', gain: {amount: -1, target: 'stock:metal'}, kind: 'success', loss: null},
    {
      choiceId: 'resolve-1',
      gain: {amount: 1.5, target: 'stock:metal'},
      kind: 'success',
      loss: null,
    },
    {
      choiceId: 'resolve-1',
      gain: {amount: 1, target: 'resolution:research'},
      kind: 'success',
      loss: null,
    },
    {choiceId: 'resolve-1', gain: null, kind: 'success', loss: {amount: 1, target: 'stock:metal'}},
    {choiceId: 'resolve-1', gain: {amount: 1, target: 'stock:metal'}, kind: 'failure', loss: null},
    {
      choiceId: 'resolve-1',
      gain: {amount: 2, target: 'stock:metal'},
      kind: 'partial',
      loss: {amount: 1, target: 'stock:metal'},
    },
    {choiceId: 'resolve-4', gain: null, kind: 'success', loss: null},
  ])('should reject an invalid edited effect %j before calling the LLM', (edit) => {
    expect(composeBrief({...setup, outcomeEdits: [edit]})).toMatchObject({
      fields: ['outcomeEdits'],
      ok: false,
    })
  })
})

describe('outcome edit boundaries', () => {
  const setup = randomSetup(731)
  it.each([0, 10])(
    'should reject an edited energy effect beyond the available stock at score %i',
    (energy) => {
      const selection = {amount: 1, target: 'stock:energy'}
      const edit =
        energy === 0
          ? {choiceId: 'resolve-1', gain: null, kind: 'failure', loss: selection}
          : {choiceId: 'resolve-1', gain: selection, kind: 'success', loss: null}
      const player = {...DEFAULT_PLAYER, current: {...DEFAULT_PLAYER.current, energy}}
      expect(composeBrief({...setup, outcomeEdits: [edit]}, player)).toMatchObject({
        fields: ['outcomeEdits'],
        ok: false,
      })
    },
  )
  it('should reject duplicate overrides and overrides for disabled outcomes', () => {
    const edit = {
      choiceId: 'resolve-1',
      gain: null,
      kind: 'failure',
      loss: {amount: 1, target: 'stock:metal'},
    }
    expect(composeBrief({...setup, outcomeEdits: [edit, edit]})).toMatchObject({
      fields: ['outcomeEdits'],
      ok: false,
    })
    expect(composeBrief({...setup, failure: false, outcomeEdits: [edit]})).toMatchObject({
      fields: ['outcomeEdits'],
      ok: false,
    })
  })
})

describe('resource meanings', () => {
  it('should provide canonical meanings, transformations and population group scale for affected resources', () => {
    const result = composeBrief({
      ...randomSetup(731),
      outcomeEdits: [
        {
          choiceId: 'resolve-1',
          gain: {amount: 1, target: 'population'},
          kind: 'success',
          loss: null,
        },
        {
          choiceId: 'resolve-1',
          gain: null,
          kind: 'failure',
          loss: {amount: 2, target: 'stock:energy'},
        },
        {choiceId: 'resolve-2', gain: {amount: 2, target: 'research'}, kind: 'success', loss: null},
        {
          choiceId: 'resolve-2',
          gain: null,
          kind: 'failure',
          loss: {amount: 3, target: 'stock:alloy'},
        },
      ],
    })
    if (!result.ok) {
      throw new Error('Expected resource context')
    }
    const context = result.narration.resourceContext
    const population = context.definitions.find((entry) => entry.id === 'population')!
    expect(population.targets).toEqual(['population'])
    expect(population.stage).toBe('source')
    expect(population.populationScale).toMatchObject({
      individualsPerUnit: null,
      kind: 'large-group',
    })
    expect(population.populationScale?.meaning).toContain('대규모 주민 집단')
    expect(population.documentation).toContain('직군으로 변형')
    expect(context.definitions.find((entry) => entry.id === 'energy')?.name).toBe('에너지')
    expect(context.definitions.map((entry) => entry.id)).not.toContain('fuel')
    expect(context.definitions.find((entry) => entry.id === 'alloy')?.documentation).toContain(
      '함선 건조',
    )
    expect(context.definitions.find((entry) => entry.id === 'research')?.documentation).toContain(
      '연구 수준',
    )
    expect(context.conversions).toContainEqual(
      expect.objectContaining({
        id: 'smelt',
        inputs: expect.arrayContaining([expect.objectContaining({amount: 3, id: 'metal'})]),
        outputs: [expect.objectContaining({amount: 2, id: 'alloy'})],
      }),
    )
    expect(context.conversions).toContainEqual(
      expect.objectContaining({id: 'train:crew', turns: 1}),
    )
    expect(
      context.relatedDocuments.find((entry) => entry.id === 'facility-workforce')?.content,
    ).toContain('가용 인구를 자동 배치함')
    expect(context.definitions.some((entry) => entry.id === 'food')).toBe(false)
    expect(context.definitions.some((entry) => entry.id === 'rare')).toBe(false)
  })
  it('should include only the resource definitions actually changed by an outcome', () => {
    const result = composeBrief({
      ...randomSetup(731),
      choiceCount: 2,
      failure: false,
      outcomeEdits: [{choiceId: 'resolve-1', gain: null, kind: 'success', loss: null}],
    })
    if (!result.ok) {
      throw new Error('Expected no resource effects')
    }
    expect(result.narration.resourceContext.definitions).toEqual([])
    expect(result.narration.resourceContext.conversions).toEqual([])
    expect(result.narration.resourceContext.relatedDocuments).toEqual([])
  })
})

describe('population affiliation and collective scale', () => {
  it('should bind population gain and loss to the actual player holder', () => {
    const result = composeBrief({
      ...randomSetup(731),
      choiceCount: 2,
      outcomeEdits: [
        {
          choiceId: 'resolve-1',
          gain: {amount: 2, target: 'population'},
          kind: 'success',
          loss: null,
        },
        {
          choiceId: 'resolve-1',
          gain: null,
          kind: 'failure',
          loss: {amount: 1, target: 'population'},
        },
      ],
      partial: false,
    })
    if (!result.ok) {
      throw new Error('Expected population context')
    }
    const resources = result.narration.resourceContext
    expect(resources.holdings).toContainEqual(
      expect.objectContaining({
        holder: {id: 'mothership', name: '모함', owner: 'player'},
        target: 'population',
        value: 20,
      }),
    )
    expect(resources.population?.scale).toMatchObject({
      individualsPerUnit: null,
      kind: 'large-group',
    })
    expect(resources.population?.externalResidents).toEqual({
      membership: 'not-player-until-joined',
      presence: 'unspecified',
    })
    expect(resources.population?.outcomes).toEqual([
      expect.objectContaining({
        after: 22,
        before: 20,
        choiceId: 'resolve-1',
        delta: 2,
        holder: {id: 'mothership', name: '모함', owner: 'player'},
        kind: 'success',
        transition: 'addition-to-holder',
      }),
      expect.objectContaining({
        after: 19,
        before: 20,
        choiceId: 'resolve-1',
        delta: -1,
        holder: {id: 'mothership', name: '모함', owner: 'player'},
        kind: 'failure',
        transition: 'loss-of-existing-members',
      }),
    ])
  })
})

describe('task completion and scene boundaries', () => {
  it('should keep full completion separate from mixed rewards and population gain', () => {
    const result = composeBrief({
      ...randomSetup(56103),
      partial: true,
      place: 'rocky',
      task: 'rescue',
      trigger: 'exploration',
    })
    if (!result.ok) {
      throw new Error('Expected completed task metadata')
    }
    expect(result.narration.context.taskScope).toMatchObject({
      coverage: 'all-introduced-task-targets',
      rewardsDefineScope: false,
      sharedAcrossChoices: true,
      task: 'rescue',
    })
    for (const outcome of result.narration.outcomes) {
      expect(outcome.completion.status).toBe(outcome.kind === 'failure' ? 'incomplete' : 'complete')
      expect(outcome.completion.scope).toBe('whole-task')
      expect(outcome.completion.evidence[0]).toMatchObject({
        after: outcome.kind === 'failure' ? 0 : 1,
        before: 0,
        required: 1,
      })
    }
  })
  it('should keep an icy parent planet separate from the orbital event location', () => {
    const result = composeBrief({
      ...randomSetup(57421),
      locationName: '해윤',
      place: 'orbit',
      task: 'rescue',
      trigger: 'exploration',
    })
    if (!result.ok) {
      throw new Error('Expected orbital scene')
    }
    expect(result.event.planet?.kind).toBe('icy')
    expect(result.narration.context.scene).toMatchObject({
      domain: 'orbital-space',
      name: '해윤 궤도',
      place: 'orbit',
      planetRole: 'reference-body',
    })
    expect(result.narration.context.scene.boundary).toContain('궤도 공간')
  })
})
