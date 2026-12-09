/** @vitest-environment jsdom */
import {createRoot, createSignal, flush} from 'solid-js'
import {describe, expect, it} from 'vitest'
import {DEFAULT_PLAYER} from '../../../game/events/player-context'
import {useContextForm} from '../use-context-form'

const setup = () =>
  createRoot(() => {
    const [value, setValue] = createSignal(structuredClone(DEFAULT_PLAYER))
    const form = useContextForm({
      onInput: setValue,
      place: () => '파코토',
      task: () => 'repair',
      value,
    })
    return {form, value}
  })
describe('useContextForm', () => {
  it('should toggle available artifact ownership without duplicating entries or changing other context', () => {
    const {form, value} = setup()
    form.artifact('ai-support-robot', true)
    flush()
    form.artifact('ai-support-robot', true)
    flush()
    form.artifact('ai-support-system', true)
    flush()
    expect(value().artifacts).toHaveLength(2)
    form.artifact('ai-support-robot', false)
    flush()
    expect(value().artifacts).toEqual([{available: true, id: 'ai-support-system'}])
    expect(value().traits).toEqual(DEFAULT_PLAYER.traits)
    expect(value().current).toEqual(DEFAULT_PLAYER.current)
  })
  it('should edit independent current values, research and traits without discarding other fields', () => {
    const {form, value} = setup()
    form.current({food: 1.2})
    flush()
    form.traits({care: 9})
    flush()
    form.research('repair', 5)
    flush()
    expect(value().current).toMatchObject({
      energy: 1.6,
      food: 1.2,
      research: {repair: 5, rescue: 0},
    })
    expect(value().traits).toMatchObject({care: 9, curiosity: 5})
    form.research('repair', 11)
    flush()
    expect(form.invalid('current', 'research', 'repair')).toBe(true)
    form.research('repair', 4)
    flush()
    expect(form.invalid('current', 'research', 'repair')).toBe(false)
  })
  it('should edit and remove distinct decisions while retaining their conditions', () => {
    const {form, value} = setup()
    form.addDecision()
    flush()
    form.addDecision()
    flush()
    expect(value().decisions[0]).toMatchObject({place: '파코토', summary: '', task: 'repair'})
    expect(value().decisions[0].id).not.toBe(value().decisions[1].id)
    expect(form.invalid('decisions', 0, 'summary')).toBe(true)
    form.decision(0, {
      conditions: {energy: 5, food: 4, researchLevel: 2, risk: 10},
      summary: '설비를 수리했다.',
    })
    flush()
    form.decision(0, {importance: 8})
    flush()
    expect(value().decisions[0]).toMatchObject({conditions: {food: 4}, importance: 8})
    expect(form.invalid('decisions', 0, 'summary')).toBe(false)
    const retained = value().decisions[0]
    form.removeDecision(1)
    flush()
    expect(value().decisions).toEqual([retained])
  })
})
